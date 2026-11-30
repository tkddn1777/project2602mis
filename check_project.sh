#!/usr/bin/env bash
#
# check_project.sh — p14.sumzip.com 서비스 (frontend:9514 / backend:9534 / db:13314) 운영 스크립트
#
# 구조: 호스트 nginx(p14.sumzip.com, HTTPS)
#         → 이 PC(192.168.0.19):9514  프런트엔드(vite) ── /api/v1 프록시 ──→ 백엔드 :9534
#                                                                              └→ MariaDB :13314 (프로젝트 전용, .data/)
#       프런트엔드·백엔드는 pm2 로 관리한다 (이름: p14-frontend / p14-backend).
#       MariaDB 는 이 스크립트가 직접 띄우고 내린다 (Docker 불필요).
#
# 사용법:
#   ./check_project.sh start     # DB → 마이그레이션 → (비어 있으면 시드) → 백엔드 → 프런트엔드 (이미 떠 있으면 건너뜀)
#   ./check_project.sh stop      # 프런트엔드 → 백엔드 → DB 종료
#   ./check_project.sh restart   # 백엔드·프런트엔드 재시작 (DB 는 떠 있으면 유지)
#   ./check_project.sh status    # 프로세스·포트·헬스체크·도메인 점검
#   ./check_project.sh seed      # 시드 데이터를 처음부터 다시 넣음 (--reset). 기존 데이터는 지워짐
#   ./check_project.sh verify    # 헬스체크 + 역할별 로그인·RBAC·실습→채점 흐름 점검 (로컬 :9514 와 https://도메인 둘 다)
#   ./check_project.sh logs      # 백엔드·프런트엔드 최근 로그
#
set -euo pipefail

# ── 설정 ────────────────────────────────────────────────────────────────
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PM2_HOME="${PM2_HOME:-$HOME/.pm2}"

# 포트·호스트는 .env 가 있으면 그 값을 쓴다 (없으면 아래 기본값). 비밀 값은 읽지 않는다.
env_val() { [ -f "$ROOT/.env" ] && grep -E "^$1=" "$ROOT/.env" | head -1 | cut -d= -f2- || true; }
FRONTEND_PORT="$(env_val FRONTEND_PORT)"; FRONTEND_PORT="${FRONTEND_PORT:-9514}"
BACKEND_PORT="$(env_val BACKEND_PORT)";   BACKEND_PORT="${BACKEND_PORT:-9534}"
DB_PORT="$(env_val DB_PORT)";             DB_PORT="${DB_PORT:-13314}"
PUBLIC_HOST="$(env_val PUBLIC_HOST)";     PUBLIC_HOST="${PUBLIC_HOST:-p14.sumzip.com}"

BACKEND_NAME="p14-backend"
FRONTEND_NAME="p14-frontend"
BACKEND_DIR="$ROOT/backend"
FRONTEND_DIR="$ROOT/frontend"

DB_BIN="${DB_BIN:-/opt/homebrew/opt/mariadb@12.0/bin}"
DB_DIR="$ROOT/.data"
DB_SOCK="$DB_DIR/run/mysql.sock"
DB_PID="$DB_DIR/run/mariadb.pid"

# pm2/npm/node 가 설치된 디렉터리 (PATH 에 없을 때 폴백). 우선순위: 환경변수 → 이 PC 의 공용 nvm → 현재 사용자 nvm 의 최신 버전
FALLBACK_NODE_BIN="${FALLBACK_NODE_BIN:-/Users/euclidsoft/.nvm/versions/node/v25.3.0/bin}"
if [ ! -x "$FALLBACK_NODE_BIN/pm2" ] && [ -d "$HOME/.nvm/versions/node" ]; then
  FALLBACK_NODE_BIN="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1)"
fi

# ── pm2 경로 해석 ───────────────────────────────────────────────────────
if ! command -v pm2 >/dev/null 2>&1 && [ -x "$FALLBACK_NODE_BIN/pm2" ]; then
  PATH="$FALLBACK_NODE_BIN:$PATH"
fi
if ! command -v pm2 >/dev/null 2>&1; then
  echo "error: pm2 를 찾을 수 없습니다 (PATH + 폴백 $FALLBACK_NODE_BIN)" >&2
  exit 1
fi
PM2_DIR="$(cd "$(dirname "$(command -v pm2)")" && pwd)"
case ":$PATH:" in *":$PM2_DIR:"*) ;; *) PATH="$PM2_DIR:$PATH" ;; esac
export PATH

# ── 헬퍼 ────────────────────────────────────────────────────────────────
listening() { lsof -iTCP:"$1" -sTCP:LISTEN -nP >/dev/null 2>&1; }
exists()    { pm2 describe "$1" >/dev/null 2>&1; }
is_online() {
  local p
  p="$(pm2 pid "$1" 2>/dev/null | tr -d '[:space:]')"
  [ -n "$p" ] && [ "$p" != "0" ]
}

wait_port() {  # port label [tries]
  local port="$1" label="$2" tries="${3:-60}" i=0
  while [ "$i" -lt "$tries" ]; do
    if listening "$port"; then echo "  ✓ $label  (:$port LISTEN)"; return 0; fi
    sleep 0.5; i=$((i + 1))
  done
  echo "  ✗ $label  (:$port 응답 없음)"
  return 1
}

# ── DB ──────────────────────────────────────────────────────────────────
db_sql() { "$DB_BIN/mariadb" --socket="$DB_SOCK" -uroot "$@"; }

start_db() {
  if listening "$DB_PORT"; then echo "  [mariadb] 이미 실행 중 — 건너뜀"; return 0; fi
  [ -x "$DB_BIN/mariadbd" ] || { echo "error: MariaDB 를 찾을 수 없습니다 ($DB_BIN)" >&2; return 1; }
  [ -d "$DB_DIR/mariadb/mysql" ] || { echo "error: DB 데이터 디렉터리가 없습니다 ($DB_DIR/mariadb). README 의 초기화 절차를 따르세요" >&2; return 1; }
  mkdir -p "$DB_DIR/run" "$DB_DIR/logs"
  rm -f "$DB_SOCK"
  nohup "$DB_BIN/mariadbd" --datadir="$DB_DIR/mariadb" --socket="$DB_SOCK" --port="$DB_PORT" \
    --bind-address=127.0.0.1 --pid-file="$DB_PID" --character-set-server=utf8mb4 \
    --collation-server=utf8mb4_unicode_ci --log-error="$DB_DIR/logs/mariadb.err" \
    >/dev/null 2>&1 &
  echo "  [mariadb] 기동됨"
}

stop_db() {
  if listening "$DB_PORT"; then
    "$DB_BIN/mariadb-admin" --socket="$DB_SOCK" -uroot shutdown >/dev/null 2>&1 \
      && echo "  [mariadb] 종료됨" || echo "  [mariadb] 종료 실패 — 수동 확인 필요"
  else
    echo "  [mariadb] 실행 중이 아님 — 건너뜀"
  fi
}

migrate_and_seed() {
  ( cd "$BACKEND_DIR" && npm run --silent migrate ) | sed 's/^/  [migrate] /'
  local n
  n="$(db_sql -N -e 'select count(*) from digital_sasu.app_user' 2>/dev/null || echo 0)"
  if [ "${n:-0}" = "0" ]; then
    echo "  [seed] 사용자가 없어 시드 데이터를 넣습니다"
    ( cd "$BACKEND_DIR" && npm run --silent seed ) | tail -3 | sed 's/^/  [seed] /'
  else
    echo "  [seed] 시드 있음 (사용자 ${n}명) — 건너뜀"
  fi
}

# ── pm2 서비스 ──────────────────────────────────────────────────────────
launch_one() {  # name dir script
  pm2 start npm --name "$1" --cwd "$2" -- run "$3" >/dev/null
}
start_one() {  # name dir script
  local name="$1" dir="$2" script="$3"
  if is_online "$name"; then
    echo "  [$name] 이미 실행 중 — 건너뜀"
  elif exists "$name"; then
    pm2 start "$name" >/dev/null && echo "  [$name] 시작됨 (재개)"
  else
    launch_one "$name" "$dir" "$script" && echo "  [$name] 신규 기동됨"
  fi
}
stop_one() {
  if exists "$1"; then pm2 stop "$1" >/dev/null && echo "  [$1] 종료됨"
  else echo "  [$1] 등록되어 있지 않음 — 건너뜀"; fi
}
restart_one() {  # name dir script
  if exists "$1"; then pm2 restart "$1" --update-env >/dev/null && echo "  [$1] 재시작됨"
  else launch_one "$1" "$2" "$3" && echo "  [$1] 신규 기동됨"; fi
}

# ── 헬스체크 ────────────────────────────────────────────────────────────
health_check() {
  echo "── 헬스체크 ──"
  local ok=0
  wait_port "$DB_PORT" "mariadb" 20           || ok=1
  wait_port "$BACKEND_PORT" "$BACKEND_NAME"   || ok=1
  wait_port "$FRONTEND_PORT" "$FRONTEND_NAME" || ok=1
  local ready
  ready="$(curl -s --max-time 8 "http://localhost:$BACKEND_PORT/health/ready" 2>/dev/null || true)"
  if printf '%s' "$ready" | grep -q '"status":"ready"'; then echo "  ✓ backend /health/ready : $ready"
  else echo "  ✗ backend /health/ready : ${ready:-무응답}"; ok=1; fi
  # 프런트엔드 → 백엔드 프록시가 이어져 있는지 (호스트 nginx 는 프런트엔드 포트만 바라본다)
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "http://localhost:$FRONTEND_PORT/api/v1/dashboard/features" 2>/dev/null || true)"
  if [ "$code" = "200" ]; then echo "  ✓ frontend :$FRONTEND_PORT → /api/v1 프록시 → backend :$BACKEND_PORT (200)"
  else echo "  ✗ /api/v1 프록시 점검 실패 (HTTP ${code:-무응답})"; ok=1; fi
  # 도메인(호스트 nginx 경유). 이 PC 에서 도메인을 풀 수 없으면 참고용으로만 표시한다.
  local dcode
  dcode="$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "https://$PUBLIC_HOST/api/v1/dashboard/features" 2>/dev/null || true)"
  if [ "$dcode" = "200" ]; then echo "  ✓ https://$PUBLIC_HOST (도메인 경유 200)"
  else echo "  ⚠ https://$PUBLIC_HOST 점검 결과 HTTP ${dcode:-무응답} — 호스트 nginx(p14.conf → 192.168.0.19:$FRONTEND_PORT)와 DNS 확인"; fi
  return "$ok"
}

usage() {
  cat <<EOF
사용법: $(basename "$0") {start|stop|restart|status|seed|verify|logs}

  start    DB·백엔드(:$BACKEND_PORT)·프런트엔드(:$FRONTEND_PORT) 시작 (이미 실행 중이면 건너뜀)
  stop     프런트엔드·백엔드·DB 종료
  restart  백엔드·프런트엔드 재시작 (DB 는 유지)
  status   프로세스와 헬스체크
  seed     시드 데이터를 처음부터 다시 넣음 (기존 데이터 삭제)
  verify   헬스체크 + 역할별 RBAC·실습→채점 흐름 점검 (로컬과 https://$PUBLIC_HOST)
  logs     백엔드·프런트엔드 최근 로그 40줄
EOF
}

case "${1:-}" in
  start)
    echo "── 시작 ──"
    start_db; wait_port "$DB_PORT" "mariadb" 60
    migrate_and_seed
    start_one "$BACKEND_NAME" "$BACKEND_DIR" start
    is_online "$FRONTEND_NAME" 2>/dev/null || rm -rf "$FRONTEND_DIR/node_modules/.vite"
    start_one "$FRONTEND_NAME" "$FRONTEND_DIR" dev
    pm2 save >/dev/null 2>&1 || true
    health_check
    ;;
  stop)
    echo "── 종료 ──"
    stop_one "$FRONTEND_NAME"; stop_one "$BACKEND_NAME"; stop_db
    ;;
  restart)
    echo "── 재시작 ──"
    start_db; wait_port "$DB_PORT" "mariadb" 60
    migrate_and_seed
    restart_one "$BACKEND_NAME" "$BACKEND_DIR" start
    # 2차 (R2-9, research P2-R13): Vite 의존성 사전 번들 캐시가 손상되면 개발 서버가 응답하지 않는다. 재시작 때 캐시를 지운다
    rm -rf "$FRONTEND_DIR/node_modules/.vite"
    restart_one "$FRONTEND_NAME" "$FRONTEND_DIR" dev
    health_check
    ;;
  status)
    pm2 describe "$BACKEND_NAME" >/dev/null 2>&1 && echo "  [$BACKEND_NAME] $(is_online "$BACKEND_NAME" && echo online || echo stopped)" || echo "  [$BACKEND_NAME] 미등록"
    pm2 describe "$FRONTEND_NAME" >/dev/null 2>&1 && echo "  [$FRONTEND_NAME] $(is_online "$FRONTEND_NAME" && echo online || echo stopped)" || echo "  [$FRONTEND_NAME] 미등록"
    health_check
    ;;
  seed)
    listening "$DB_PORT" || { echo "error: DB 가 꺼져 있습니다. 먼저 start 하세요" >&2; exit 1; }
    ( cd "$BACKEND_DIR" && npm run --silent seed -- --reset ) | tail -12
    ;;
  verify)
    health_check || { echo "error: 헬스체크 실패 — 먼저 ./check_project.sh start" >&2; exit 1; }
    command -v python3 >/dev/null 2>&1 || { echo "error: python3 가 필요합니다" >&2; exit 1; }
    echo "── 기능 점검 (로컬 :$FRONTEND_PORT) ──"
    python3 "$ROOT/deploy/smoke_check.py" "http://localhost:$FRONTEND_PORT/api/v1" | sed 's/^/  /'; rc=${PIPESTATUS[0]}
    echo "── 기능 점검 (https://$PUBLIC_HOST) ──"
    if curl -s -o /dev/null --max-time 8 "https://$PUBLIC_HOST/api/v1/dashboard/features"; then
      python3 "$ROOT/deploy/smoke_check.py" "https://$PUBLIC_HOST/api/v1" | sed 's/^/  /'; [ "${PIPESTATUS[0]}" = 0 ] || rc=1
    else echo "  ⚠ 도메인에 연결할 수 없어 건너뜀"; fi
    exit "$rc"
    ;;
  logs)
    pm2 logs "$BACKEND_NAME" --lines 40 --nostream 2>&1 | tail -45
    pm2 logs "$FRONTEND_NAME" --lines 20 --nostream 2>&1 | tail -25
    ;;
  *) usage; exit 1 ;;
esac
