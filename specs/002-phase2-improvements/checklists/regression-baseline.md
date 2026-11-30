# 회귀 기준선 (2차 변경 전, 2026-11-30)

- 측정: `./check_project.sh verify` (로컬 :9514, https://p14.sumzip.com)
- 결과: 두 대상 모두 **ALL OK** (30개 항목 PASS: 공개 대시보드, 비로그인 401, 역할별 RBAC 403/200, 실습 시작→G4→종단→최종 제출→채점, 전문가 큐, 관리자 채점, IT 역할 부여·회수, 역할 전환)
- 측정 직전 상태: Vite 개발 서버(:9514)가 의존성 사전 번들 캐시 손상으로 응답하지 않아(로그 "file does not exist … .vite/deps/…") 로컬·도메인 모두 HTTP 000이었다. `./check_project.sh restart` 뒤 정상(200). R2-9 시작 버튼 장애 원인 후보 (a)와 관련(research P2-R13).
- 1차 quickstart 수동 시나리오 1~24: 1차 구현 시 `verify`가 대표 흐름을 자동 점검한다. 수동 재실행은 T074에서 2차 결과와 함께 기록한다.
