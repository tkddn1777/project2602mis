# Data Model: 2차 개선 (002-phase2-improvements)

기준선은 1차 스키마다(`backend/migrations/001~009`, 테이블 52개). 2차는 **기존 테이블에 NULL 허용·기본값 컬럼을 더하고, 새 테이블 5개와 뷰 1개를 추가하고, 뷰 4개와 트리거 몇 개를 다시 만든다**. 기존 컬럼의 삭제·이름 변경·형 변경은 하지 않는다.

## 1. 변경 요약

| 구분 | 대상 | 변경 | 근거 |
|---|---|---|---|
| 컬럼 추가 | `scenario_mission` | `target_record_no INTEGER NULL` | FR-251·253, P2-R7 |
| 컬럼 추가 | `scenario_step` | `criterion_summary VARCHAR(1000) NULL` | FR-223·227, P2-R2 |
| 컬럼 추가 | `step_choice` | `explanation_text VARCHAR(1000) NULL` | FR-227, P2-R2 |
| 컬럼 추가 | `practice_run` | `test_mode BOOLEAN NOT NULL DEFAULT FALSE` | FR-213·214, P2-R6 |
| 컬럼 추가 | `step_attempt` | `record_no INTEGER NULL` | FR-254, P2-R7 |
| 컬럼 추가 | `feedback_turn` | `my_answer_text`, `criterion_text`, `criterion_source`, `gap_text`, `gap_source`, `answer_text`, `test_llm_mode` (모두 NULL 허용) | FR-221~235, P2-R2·R4·R6 |
| 새 테이블 | `step_field_explanation` | 입력 칸별 해설 | FR-227 |
| 새 테이블 | `step_recall_field` | 단계별 재표시 항목 | FR-252 |
| 새 테이블 | `rubric_criterion` | 서술 Rubric 평가 기준 항목 | FR-266·267 |
| 새 테이블 | `grading_missing_criterion` | 서술 감점 시 빠진 항목 | FR-266, 1차 FR-083 |
| 새 테이블 | `resolution_missing_criterion` | 전문가 확정 때 고른 빠진 항목(선택) | FR-266, 1차 FR-063 |
| 새 뷰 | `v_run_objective_rate` | 실습 단위 객관 득점률 | FR-261~263, P2-R8 |
| 뷰 변경 | `v_feedback_display` | 세 줄·출처별 표시 규칙, 질문 턴 판정 제거 | FR-224·231 |
| 뷰 변경 | `v_judgment_target_run` | `test_mode = FALSE`만 | FR-214 |
| 뷰 변경 | 전문가 큐·관리자 채점·KPI 계열 뷰(`007_views.sql`의 `practice_run` 조인 뷰) | `test_mode = FALSE`만 | FR-214 |
| 트리거 변경 | `trg_choice_bi/bu`, `trg_step_bu`(기존) | 해설·기준 요약의 연결 조문 번호 검사 추가. 게시 판 불변 검사는 그대로 | FR-227, P2-R3 |
| 트리거 추가 | 새 테이블 4개(`step_field_explanation`, `step_recall_field`, `rubric_criterion`, `grading_missing_criterion`) | 게시 판 불변(BI/BU/BD), 해설 조문 검사, 항목 소속 검사 | 1차 FR-024 |
| 트리거 변경 | `trg_version_bu`(게시 전환) | 게시 시점 재검사: 해설·기준 요약의 조문 번호가 아직 연결 조문인지 | P2-R3 |

`rubric_criteria`(문장), `is_correct`, `guide_text`, `next_action_text`처럼 2차에서 화면 용도가 바뀌는 기존 컬럼도 **값과 정의를 그대로 둔다**. 과거 기록 표시(RG-15)와 감사가 이 값을 쓴다.

## 2. 마이그레이션 파일

1차 러너(`backend/migrations/runner.ts`)가 번호 순서로 적용하고 `schema_migration`에 기록한다. 모든 문장은 다시 돌려도 안전하게 쓴다(`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE VIEW`, `DROP TRIGGER IF EXISTS` 후 `CREATE TRIGGER`).

| 파일 | 내용 |
|---|---|
| `010_phase2_columns.sql` | §1의 컬럼 추가 전부. `feedback_turn` 출처 컬럼 CHECK(`IN ('expert','ai')` 또는 NULL) |
| `011_phase2_tables.sql` | 새 테이블 5개, FK, UNIQUE, CHECK |
| `012_phase2_views.sql` | `v_run_objective_rate` 생성, 변경 뷰 재생성 |
| `013_phase2_triggers.sql` | 트리거 재생성·추가(`DELIMITER //` 구문, 1차 008과 같은 형식) |

데이터를 고치는 `UPDATE`는 없다. 새 컬럼은 NULL이나 기본값으로 채워지고, 그 값이 곧 "1차와 같은 동작"을 뜻하도록 설계했다(§4).

## 3. 엔터티 상세

### 3.1 `scenario_mission.target_record_no` (미션 대상 정보)

- 탑재 데이터셋의 `record_no`를 가리킨다. NULL이면 "대상 미지정"이다.
- 검증:
  - 1 이상(CHECK).
  - 데이터셋은 실습 시작 때 정해지므로(1차 FR-045) 범위 검증은 실습 시작 때 서비스가 한다. 범위 밖이면 자동 선택 없이 안내만 보인다.
- 게시 판 불변: 기존 `trg_mission_bu`가 그대로 막는다(ALTER로 더한 컬럼도 같은 트리거 대상).
- 게시 조건: 입력 폼 단계가 있는 미션에 NULL이면 `warn NO_TARGET`.

### 3.2 `scenario_step.criterion_summary`, `step_choice.explanation_text`, `step_field_explanation` (전문가 해설)

```sql
CREATE TABLE IF NOT EXISTS step_field_explanation (
  step_id          BIGINT        NOT NULL,
  field_key        VARCHAR(100)  NOT NULL,
  explanation_text VARCHAR(1000) NOT NULL,
  CONSTRAINT pk_step_field_expl PRIMARY KEY (step_id, field_key),
  CONSTRAINT fk_sfe_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT chk_sfe_text CHECK (CHAR_LENGTH(TRIM(explanation_text)) > 0)
);
```

- **조문 번호 검사**(트리거, 서비스 동일 규칙): 텍스트에 그 단계 `step_clause_link`의 `clause_code` 중 하나 이상이 들어 있어야 한다. 위반 메시지는 `P1: explanation must cite a linked clause`다.
- 구현 메모: 1차 트리거(`trg_step_bu`, `trg_choice_bi/bu`)는 고치지 않고 같은 이벤트에 2차 검사 트리거(`trg_step_p2_*`, `trg_choice_p2_*`, `trg_version_p2_bu`, `trg_run_p2_bu`)를 더했다. 단계 삽입 시점에는 조문 연결이 아직 없으므로 기준 요약은 연결 뒤 UPDATE 로만 넣는다(`trg_step_p2_bi`). 새 판 복사 때는 클론 화면을 먼저 복사한다(칸 해설이 화면 필드를 가리킴).
- `step_field_explanation.field_key`는 그 단계 `clone_screen_key` 화면의 `clone_field`에 있어야 한다(트리거).
- 게시 판 불변: `step_choice`·`scenario_step`은 기존 트리거로 막는다. `step_field_explanation`은 새 BI/BU/BD 트리거로 막는다.
- 게시 시점 재검사: 초안에서 조문 연결을 지운 뒤 남은 해설은 `trg_version_bu`가 게시를 거부한다. 저작 화면에서는 `block EXPL_UNLINKED`로 미리 보인다.
- 미등록은 게시 조건 `info NO_EXPLANATION`이다.

### 3.3 `step_recall_field` (단계별 재표시 항목)

```sql
CREATE TABLE IF NOT EXISTS step_recall_field (
  step_id             BIGINT        NOT NULL,
  sort_no             INTEGER       NOT NULL,
  dataset_field_name  VARCHAR(100)  NOT NULL,   -- 탑재 데이터셋의 필드 이름
  label               VARCHAR(100)  NOT NULL,   -- 화면 표시 이름(예: 입사일)
  CONSTRAINT pk_step_recall PRIMARY KEY (step_id, sort_no),
  CONSTRAINT uq_step_recall UNIQUE (step_id, dataset_field_name),
  CONSTRAINT fk_srf_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT chk_srf_sort CHECK (sort_no >= 1)
);
```

- 표시 값은 실습 데이터셋의 대상 레코드 변환 값(`v_loaded_value`)뿐이다(원칙 III). 대상 미지정이면 표시하지 않는다.

### 3.4 `rubric_criterion`, `grading_missing_criterion`, `resolution_missing_criterion` (평가 기준 항목)

```sql
CREATE TABLE IF NOT EXISTS rubric_criterion (
  criterion_id  BIGINT       NOT NULL AUTO_INCREMENT,
  step_id       BIGINT       NOT NULL,
  item_no       INTEGER      NOT NULL,
  label         VARCHAR(300) NOT NULL,
  CONSTRAINT pk_rubric_criterion PRIMARY KEY (criterion_id),
  CONSTRAINT uq_rubric_criterion UNIQUE (step_id, item_no),
  CONSTRAINT fk_rc_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT chk_rc_item CHECK (item_no >= 1),
  CONSTRAINT chk_rc_label CHECK (CHAR_LENGTH(TRIM(label)) > 0)
);
CREATE TABLE IF NOT EXISTS grading_missing_criterion (
  line_id       BIGINT NOT NULL,
  criterion_id  BIGINT NOT NULL,
  CONSTRAINT pk_gmc PRIMARY KEY (line_id, criterion_id),
  CONSTRAINT fk_gmc_line FOREIGN KEY (line_id) REFERENCES grading_line (line_id),
  CONSTRAINT fk_gmc_crit FOREIGN KEY (criterion_id) REFERENCES rubric_criterion (criterion_id)
);
CREATE TABLE IF NOT EXISTS resolution_missing_criterion (
  resolution_id BIGINT NOT NULL,
  criterion_id  BIGINT NOT NULL,
  CONSTRAINT pk_rmc PRIMARY KEY (resolution_id, criterion_id),
  CONSTRAINT fk_rmc_res FOREIGN KEY (resolution_id) REFERENCES expert_resolution (resolution_id),
  CONSTRAINT fk_rmc_crit FOREIGN KEY (criterion_id) REFERENCES rubric_criterion (criterion_id)
);
```

- `rubric_criterion`은 서술 단계(`step_type='narrative'`)에만 넣을 수 있다(트리거). 게시 판 불변은 BI/BU/BD 트리거로 강제한다.
- `grading_missing_criterion`·`resolution_missing_criterion`의 항목은 해당 행 단계의 항목이어야 한다(트리거). 기록 테이블이라 INSERT만 허용하고 UPDATE·DELETE는 거부한다(1차 채점 이력과 같은 방식).
- 기존 `scenario_step.rubric_criteria`는 그대로 "Rubric 등록 여부"의 판단 기준이다. 항목 테이블은 보조다.

### 3.5 `practice_run.test_mode`, `feedback_turn.test_llm_mode` (시험 모드)

- `test_mode`는 실습 시작 때 활성 역할이 시험 권한(`test.llm.mode`)을 가졌으면 TRUE다. 이후 바뀌지 않는다(서비스에서 UPDATE 하지 않음. 1차 `practice_run` 갱신 경로는 종료·중단뿐이다).
- `test_llm_mode`는 응답 모드를 지정한 턴에만 `match`·`mismatch`·`delay`·`fail`로 남는다.
- 시험 실습은 `assignment_id` NULL로 시작한다. 1차 트리거 `trg_run_bi`(현재 게시 판만 시작)는 그대로 적용된다.

### 3.6 `step_attempt.record_no`

- 입력 폼 제출 때 화면에서 고른 레코드 번호다. 분기·서술은 NULL이다. 1차 제출 기록 보존 규칙(FR-047)에 따라 다른 컬럼처럼 수정하지 않는다.

### 3.7 `feedback_turn` 세 줄·출처·답변 컬럼

| 컬럼 | 형 | 뜻 |
|---|---|---|
| `my_answer_text` | TEXT NULL | '내 답'. 서버가 제출에서 만든 사실 문장. 오답 제출 턴에만 |
| `criterion_text` / `criterion_source` | TEXT NULL / VARCHAR(6) NULL | '조문 기준'과 출처(`expert`·`ai`) |
| `gap_text` / `gap_source` | TEXT NULL / VARCHAR(6) NULL | '차이'와 출처 |
| `answer_text` | TEXT NULL | 추가 질문 응답 본문 |

> 구현 메모(2026-11-30): `feedback_turn` 은 utf8mb4 에서 기존 VARCHAR(4000) 컬럼이 여러 개라 VARCHAR 로 더하면 행 크기 한도(65,535바이트)를 넘는다. 긴 글 컬럼은 TEXT 로 두고 길이는 서비스에서 제한한다.
| `test_llm_mode` | VARCHAR(10) NULL | 시험 응답 모드 |

- 출처 컬럼 CHECK: 텍스트가 NULL이면 출처도 NULL, 텍스트가 있으면 출처는 `expert`·`ai` 중 하나다.
- 2차 이전 턴은 모두 NULL이고, 화면은 1차 방식(`guide_text`·`next_action_text`)으로 보인다(RG-15).

### 3.8 뷰

**`v_feedback_display`** (재생성, 기존 컬럼 유지 + 추가)

| 컬럼 | 규칙 |
|---|---|
| `is_correct_shown` | `outcome='matched' AND turn_kind='submission'`일 때만 `is_correct` (질문·재분석 턴은 NULL) |
| `my_answer_shown` | 늘 `my_answer_text` |
| `criterion_shown` | `criterion_source='expert'` 또는 (`criterion_source='ai'` AND `outcome='matched'`)일 때 `criterion_text` |
| `gap_shown` | 위와 같은 규칙으로 `gap_text` |
| `answer_shown` | `outcome='matched'`일 때 `answer_text` |
| `guide_text_shown`, `next_action_shown` | 1차 그대로 |

**`v_run_objective_rate`** (신규): `v_objective_rate`와 같은 식을 `practice_run` 단위로 계산한다(배정 조인 없음). 종료되지 않은 실습도 채점된 미션만으로 계산하고, `missions_total`·`missions_graded`를 함께 내보낸다.

**`v_judgment_target_run`과 큐·집계 뷰**: `practice_run` 조인 조건에 `r.test_mode = FALSE`를 더한다. 기존 행은 모두 FALSE라서 결과가 바뀌지 않는다(§4 검증 쿼리 Q3).

## 4. 기존 데이터 보존 절차

### 4.1 보존 근거

| 변경 | 기존 행에 일어나는 일 | 동작 영향 |
|---|---|---|
| NULL 허용 컬럼 추가 | 값이 NULL | NULL = "2차 정보 없음" → 1차 동작 그대로(대상 미지정, 해설 없음, 세 줄 없음) |
| `test_mode DEFAULT FALSE` | 모두 FALSE | 지금까지의 실습은 모두 신입사원 실습이었다(1차에서 관리자·IT에 실습 권한 없음) → 정상 실습으로 계속 집계 |
| 새 테이블 | 빈 테이블 | 항목·해설·재표시가 없는 판 → Edge Cases의 1차 동작 |
| 뷰 재생성 | 데이터 변화 없음 | `test_mode=FALSE` 조건은 기존 행 전부를 통과시킨다 |
| 트리거 재생성 | 데이터 변화 없음 | 새 검사는 새 컬럼·새 테이블에 값이 들어올 때만 동작 |

게시된 판은 1차 트리거로 고정되어 있으므로 2차 마이그레이션도 그 판의 미션·단계·선택지를 **고치지 않는다**(고치려 하면 트리거가 거부한다). 기존 판에 2차 정보를 넣으려면 전문가가 새 판을 만든다.

### 4.2 적용 절차 (운영 중인 DB)

1. **점검 시점 공지와 쓰기 정지**: `pm2 stop p14-backend p14-frontend`로 앱만 멈추고 DB는 띄워 둔다. `./check_project.sh stop`은 DB까지 내리므로 여기서는 쓰지 않는다.
2. **백업**: DB 전체를 덤프한다. 접속 값은 `.env`에서 읽고 명령에 직접 쓰지 않는다. 트리거·뷰를 포함한다.
   ```bash
   set -a; . ./.env; set +a
   DB_BIN="${DB_BIN:-/opt/homebrew/opt/mariadb@12.0/bin}"   # check_project.sh 와 같은 경로(PATH 에 mariadb-dump 없음)
   mkdir -p backups && "$DB_BIN/mariadb-dump" --single-transaction --routines --triggers \
     -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" > "backups/pre-002-$(date +%Y%m%d%H%M).sql"
   ```
   `backups/`는 `.gitignore`에 넣는다. 덤프 파일에는 변환 값만 있다(원칙 III).
3. **적용 전 기록(Q1)**: 모든 테이블의 행 수와 핵심 뷰 결과를 파일로 남긴다.
   ```sql
   SELECT table_name, table_rows FROM information_schema.tables WHERE table_schema = DATABASE();   -- 근사치라 아래 정확 집계를 함께
   SELECT 'practice_run', COUNT(*) FROM practice_run UNION ALL SELECT 'step_attempt', COUNT(*) FROM step_attempt
   UNION ALL SELECT 'feedback_turn', COUNT(*) FROM feedback_turn UNION ALL SELECT 'grading_line', COUNT(*) FROM grading_line
   UNION ALL SELECT 'completion_judgment', COUNT(*) FROM completion_judgment;  -- 실제 스크립트는 전 테이블
   SELECT * FROM v_objective_rate ORDER BY assignment_id, run_id;           -- Q3 비교용
   SELECT * FROM v_grading_status ORDER BY grading_id;
   ```
   이 집계는 `backend/migrations/tools/snapshot.ts`(신규, 조회만)로 자동화하고 결과를 `backups/`에 JSON으로 둔다.
4. **적용**: `cd backend && npm run migrate` → 010~013 적용, `schema_migration`에 기록된다.
5. **적용 후 검증**: `snapshot.ts --compare`로 확인한다.
   - **Q2**: 모든 기존 테이블의 행 수가 적용 전과 같다.
   - **Q3**: `v_objective_rate`, `v_grading_status`, `v_judgment_target_run` 결과가 적용 전과 행 단위로 같다.
   - **Q4**: `SELECT COUNT(*) FROM practice_run WHERE test_mode = TRUE` = 0, 새 테이블 5개의 행 수 = 0.
   - **Q5**: 배정이 있는 모든 실습에서 `v_run_objective_rate.rate_pct = v_objective_rate.rate_pct`.
   - **Q6**: 게시된 판 하나에 `UPDATE scenario_mission SET target_record_no=1`을 시도해 트리거가 거부한다(트랜잭션 안에서 시도 후 ROLLBACK).
6. **재기동과 점검**: `pm2 start p14-backend p14-frontend` → `./check_project.sh verify`(1차 흐름 점검) → 2차 quickstart 수동 시나리오.
7. **실패 시 되돌리기**:
   - 마이그레이션 도중 실패: 러너는 파일 단위로 기록하므로 실패한 파일만 미적용으로 남는다. 원인을 고친 뒤 다시 돌린다(모든 문장이 재실행 안전).
   - 검증 실패나 기능 문제: 먼저 **코드만 1차 커밋으로 되돌린다**. 새 컬럼·테이블은 1차 코드가 읽지 않고, 기존 컬럼은 그대로라서 1차 코드가 정상 동작한다. 스키마까지 되돌려야 하면 2단계 덤프로 복원한다(복원 전 그 사이 생긴 실습 기록은 별도 덤프로 보관).

### 4.3 팀 DB(`ABC9pioneer14`)로 옮기는 경우

research P2-R15대로 소유자 확인 뒤에만 한다. 순서는 다음과 같다.
1. 1차 R4 사전 점검(버전, 트리거 생성 권한, 기존 테이블 유무). 기존 테이블이 있으면 중단한다.
2. 빈 팀 DB에 001~013 적용.
3. 현재 DB의 데이터를 데이터 전용 덤프(`--no-create-info --skip-triggers`)로 옮긴다. 트리거는 이관 뒤 다시 켜진 상태로 Q2~Q5를 같은 방법으로 비교한다.
4. `.env`의 DB 접속 값을 팀 DB로 바꾸고 재기동한다. 이전 DB는 검증이 끝날 때까지 지우지 않는다.

## 5. 쓰기 소유 (1차 SD_04 단일 쓰기 소유 유지)

| 테이블·컬럼 | 쓰기 모듈 |
|---|---|
| `scenario_mission.target_record_no`, `scenario_step.criterion_summary`, `step_choice.explanation_text`, `step_field_explanation`, `step_recall_field`, `rubric_criterion` | M06 저작 |
| `practice_run.test_mode`, `step_attempt.record_no` | M08 실습 |
| `feedback_turn` 신규 컬럼 | M09 피드백 |
| `grading_missing_criterion`, `resolution_missing_criterion` | M10 채점 |

`backend/tests/lint/boundaries.ts`의 쓰기 소유 표에 위 항목을 더해 CI에서 검사한다.
