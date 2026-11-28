-- =====================================================================
-- ddbm_ddl.sql — 디지털 사수 온보딩 시뮬레이터 [추론] 데이터베이스 DDL
-- 짝 문서 : SD_03_데이터베이스설계서_DDBM캔버스.md
-- 기준    : 표준 SQL. DBMS 전용 구문은 줄마다 [DBMS] 주석으로 이유를 남긴다.
-- 검증    : MariaDB 12.0.2 에서 (1) 무오류 실행 (2) 2회 연속 재실행(멱등)
--           (3) 위반 시도 거부 확인(문서 §15-5 표) 3종 통과.
-- 순서    : FK 의존 위상 정렬 — G(공통 기반) -> A -> B -> C -> D -> E -> F -> G(게이트)
--           -> 트리거 -> 뷰 -> 기준 데이터.
-- 이탈 기록(논리 설계 대비 실행 중 수정):
--   1. IDENTITY 열은 MariaDB 미지원 -> AUTO_INCREMENT 로 바꿨다. [DBMS]
--   2. 다중 행 조건 BR 은 CHECK 로 표현 불가 -> 트리거(SIGNAL 45000)로 옮겼다. [DBMS: SQL/PSM 방언]
--   3. 마스킹 뷰의 문자열 결합은 표준 || 가 MariaDB 기본 모드에서 OR 로 해석돼 CONCAT 으로 바꿨다. [DBMS]
--   4. 열린 게이트 1건 제약은 부분 인덱스(비표준) 대신 GENERATED 열 + UNIQUE 로 구현했다.
--   5. CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE VIEW / DROP TRIGGER IF EXISTS 는
--      표준 밖이지만 멱등 실행을 위해 썼다(PostgreSQL·MariaDB 공통 지원). [DBMS]
-- 상수 미기재: 보존기간·LLM 허용 응답시간·수료 기준·KPI 정의는 원천에 없다(문서 §18).
-- =====================================================================

-- ---------------------------------------------------------------------
-- G 공통 기반 : 사용자·역할·인증
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_user (
  user_id        BIGINT       NOT NULL AUTO_INCREMENT,          -- [DBMS] IDENTITY 대체
  sso_subject    VARCHAR(200) NOT NULL,                          -- SSO 식별자 (BR-OB-08)
  sso_login_id   VARCHAR(200) NOT NULL,                          -- S0 계정(마스킹 뷰로만 표출)
  display_name   VARCHAR(100) NOT NULL,                          -- S3/S5-B/S6 신입사원(마스킹 뷰로만 표출)
  job_family     VARCHAR(20)  NULL,                              -- S3 신입사원 직무
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_app_user PRIMARY KEY (user_id),
  CONSTRAINT uq_app_user_sso UNIQUE (sso_subject),
  CONSTRAINT chk_app_user_job CHECK (job_family IS NULL OR job_family IN ('payroll','accounting','sales'))
);

CREATE TABLE IF NOT EXISTS user_role (
  user_id  BIGINT      NOT NULL,
  role     VARCHAR(20) NOT NULL,
  CONSTRAINT pk_user_role PRIMARY KEY (user_id, role),
  CONSTRAINT fk_user_role_user FOREIGN KEY (user_id) REFERENCES app_user (user_id),
  -- U8: 역할이 화면을 가른다. admin 신원은 미확정(문서 §18-3)
  CONSTRAINT chk_user_role CHECK (role IN ('trainee','expert','hr','it','admin'))
);

CREATE TABLE IF NOT EXISTS auth_attempt (
  auth_id       BIGINT       NOT NULL AUTO_INCREMENT,
  sso_subject   VARCHAR(200) NOT NULL,
  user_id       BIGINT       NULL,                               -- 실패 시 미식별 가능
  attempted_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result        VARCHAR(10)  NOT NULL,
  CONSTRAINT pk_auth_attempt PRIMARY KEY (auth_id),
  CONSTRAINT fk_auth_user FOREIGN KEY (user_id) REFERENCES app_user (user_id),
  -- G3: 인증 결과는 성공/실패 둘뿐
  CONSTRAINT chk_auth_result CHECK (result IN ('success','fail')),
  CONSTRAINT chk_auth_success_user CHECK (result <> 'success' OR user_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS gate_def (
  gate_code        CHAR(2)      NOT NULL,
  gate_name        VARCHAR(100) NOT NULL,
  process_step     VARCHAR(10)  NOT NULL,
  subject_type     VARCHAR(30)  NOT NULL,
  release_type     CHAR(1)      NOT NULL,                        -- C2 변형 A/B/C/D
  standard_message VARCHAR(200) NOT NULL,                        -- SD_02 §11 표준 문구
  CONSTRAINT pk_gate_def PRIMARY KEY (gate_code),
  CONSTRAINT chk_gate_code CHECK (gate_code IN ('G0','G1','G2','G3','G4','G5','G6','G7','G8','G9')),
  CONSTRAINT chk_gate_release CHECK (release_type IN ('A','B','C','D'))
);

-- ---------------------------------------------------------------------
-- A 학습 데이터 비식별 탑재 (P0 / S1, 쓰기 주체: IT)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS intake_batch (
  batch_id      BIGINT      NOT NULL AUTO_INCREMENT,
  batch_code    VARCHAR(20) NOT NULL,                            -- S1 반입 건 DS-0007
  intake_mode   VARCHAR(20) NOT NULL,                            -- S1 반입 방식
  requested_by  BIGINT      NOT NULL,
  created_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_intake_batch PRIMARY KEY (batch_id),
  CONSTRAINT uq_intake_batch_code UNIQUE (batch_code),
  CONSTRAINT fk_intake_batch_user FOREIGN KEY (requested_by) REFERENCES app_user (user_id),
  -- UC2 기본흐름 1 / A1
  CONSTRAINT chk_intake_mode CHECK (intake_mode IN ('source','synthetic_all'))
);

CREATE TABLE IF NOT EXISTS intake_source (
  source_id    BIGINT      NOT NULL AUTO_INCREMENT,
  batch_id     BIGINT      NOT NULL,
  source_kind  VARCHAR(20) NOT NULL,                             -- S1 점검 결과 '대상'
  CONSTRAINT pk_intake_source PRIMARY KEY (source_id),
  CONSTRAINT uq_intake_source UNIQUE (batch_id, source_kind),
  CONSTRAINT fk_intake_source_batch FOREIGN KEY (batch_id) REFERENCES intake_batch (batch_id),
  -- Intent [핵심 데이터] 2 : 업무 처리 이력·에러 로그·FAQ 로그 / UC2 A1 합성
  CONSTRAINT chk_source_kind CHECK (source_kind IN ('work_history','error_log','faq_log','synthetic'))
);

CREATE TABLE IF NOT EXISTS intake_field (
  field_id          BIGINT       NOT NULL AUTO_INCREMENT,
  batch_id          BIGINT       NOT NULL,
  field_name        VARCHAR(100) NOT NULL,                       -- S1 항목
  sensitivity_kind  VARCHAR(30)  NOT NULL,                       -- S1 민감 구분 (값 집합 '등' -> 열린 집합, §18-8)
  treatment         VARCHAR(10)  NOT NULL,                       -- S1 처리 방식(현재 선택)
  CONSTRAINT pk_intake_field PRIMARY KEY (field_id),
  CONSTRAINT uq_intake_field UNIQUE (batch_id, field_name),
  CONSTRAINT fk_intake_field_batch FOREIGN KEY (batch_id) REFERENCES intake_batch (batch_id),
  -- BR-OB-05: 처리 방식은 마스킹/합성뿐. '원본 유지' 값 자체를 두지 않는다
  CONSTRAINT chk_field_treatment CHECK (treatment IN ('mask','synthetic'))
);

CREATE TABLE IF NOT EXISTS transform_run (
  run_id       BIGINT    NOT NULL AUTO_INCREMENT,
  batch_id     BIGINT    NOT NULL,
  run_no       INTEGER   NOT NULL,                               -- G0 재변환 회차
  executed_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  executed_by  BIGINT    NOT NULL,
  CONSTRAINT pk_transform_run PRIMARY KEY (run_id),
  CONSTRAINT uq_transform_run UNIQUE (batch_id, run_no),
  CONSTRAINT fk_transform_run_batch FOREIGN KEY (batch_id) REFERENCES intake_batch (batch_id),
  CONSTRAINT fk_transform_run_user FOREIGN KEY (executed_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_run_no CHECK (run_no >= 1)
);

CREATE TABLE IF NOT EXISTS masked_value (
  value_id           BIGINT        NOT NULL AUTO_INCREMENT,
  run_id             BIGINT        NOT NULL,
  field_id           BIGINT        NOT NULL,
  record_no          INTEGER       NOT NULL,
  transformed_value  VARCHAR(1000) NOT NULL,                     -- 변환 값만 저장. 원본 열 없음 (BR-OB-05 · U6)
  applied_treatment  VARCHAR(10)   NOT NULL,                     -- 유도인데 저장: 변환 시점 처리 방식 고정(§2-3 D-03)
  CONSTRAINT pk_masked_value PRIMARY KEY (value_id),
  CONSTRAINT uq_masked_value UNIQUE (run_id, field_id, record_no),
  CONSTRAINT fk_masked_value_run FOREIGN KEY (run_id) REFERENCES transform_run (run_id),
  CONSTRAINT fk_masked_value_field FOREIGN KEY (field_id) REFERENCES intake_field (field_id),
  -- BR-OB-05
  CONSTRAINT chk_applied_treatment CHECK (applied_treatment IN ('mask','synthetic'))
);

CREATE TABLE IF NOT EXISTS residual_check (
  check_id    BIGINT      NOT NULL AUTO_INCREMENT,
  run_id      BIGINT      NOT NULL,
  source_id   BIGINT      NOT NULL,
  result      VARCHAR(10) NOT NULL,                              -- S1 점검 결과
  checked_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_residual_check PRIMARY KEY (check_id),
  CONSTRAINT uq_residual_check UNIQUE (run_id, source_id),
  CONSTRAINT fk_residual_run FOREIGN KEY (run_id) REFERENCES transform_run (run_id),
  CONSTRAINT fk_residual_source FOREIGN KEY (source_id) REFERENCES intake_source (source_id),
  -- G0 판정 입력
  CONSTRAINT chk_residual_result CHECK (result IN ('pass','residual'))
);

CREATE TABLE IF NOT EXISTS infosec_review (
  review_id    BIGINT      NOT NULL AUTO_INCREMENT,
  batch_id     BIGINT      NOT NULL,
  result       VARCHAR(10) NOT NULL,
  reviewed_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by  BIGINT      NOT NULL,
  CONSTRAINT pk_infosec_review PRIMARY KEY (review_id),
  CONSTRAINT fk_infosec_batch FOREIGN KEY (batch_id) REFERENCES intake_batch (batch_id),
  CONSTRAINT fk_infosec_user FOREIGN KEY (recorded_by) REFERENCES app_user (user_id),
  -- G1 판정 입력 (Intent [핵심 파트너] 3)
  CONSTRAINT chk_infosec_result CHECK (result IN ('pass','fail'))
);

CREATE TABLE IF NOT EXISTS loaded_dataset (
  dataset_id   BIGINT    NOT NULL AUTO_INCREMENT,
  batch_id     BIGINT    NOT NULL,
  run_id       BIGINT    NOT NULL,                               -- 점검 통과 회차
  review_id    BIGINT    NOT NULL,                               -- 통과한 보안성 검토
  approved_by  BIGINT    NOT NULL,
  loaded_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_loaded_dataset PRIMARY KEY (dataset_id),
  CONSTRAINT uq_loaded_dataset_batch UNIQUE (batch_id),         -- H1: 반입 건당 탑재 1회
  CONSTRAINT fk_loaded_batch FOREIGN KEY (batch_id) REFERENCES intake_batch (batch_id),
  CONSTRAINT fk_loaded_run FOREIGN KEY (run_id) REFERENCES transform_run (run_id),
  CONSTRAINT fk_loaded_review FOREIGN KEY (review_id) REFERENCES infosec_review (review_id),
  CONSTRAINT fk_loaded_user FOREIGN KEY (approved_by) REFERENCES app_user (user_id)
);

-- ---------------------------------------------------------------------
-- B 시나리오·채점기준 저작·게시 (P1 / S2, 쓰기 주체: 현업 전문가)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sop_document (
  doc_id  BIGINT       NOT NULL AUTO_INCREMENT,
  title   VARCHAR(200) NOT NULL,                                 -- C3 출처
  CONSTRAINT pk_sop_document PRIMARY KEY (doc_id)
);

CREATE TABLE IF NOT EXISTS sop_clause (
  clause_id    BIGINT        NOT NULL AUTO_INCREMENT,
  doc_id       BIGINT        NOT NULL,
  clause_code  VARCHAR(50)   NOT NULL,                           -- 조문 칩 라벨
  body         VARCHAR(8000) NOT NULL,                           -- C3 조문 원문 / G5·E1 대체 출력
  CONSTRAINT pk_sop_clause PRIMARY KEY (clause_id),
  CONSTRAINT uq_sop_clause UNIQUE (doc_id, clause_code),
  CONSTRAINT fk_sop_clause_doc FOREIGN KEY (doc_id) REFERENCES sop_document (doc_id)
);

CREATE TABLE IF NOT EXISTS scenario (
  scenario_id  BIGINT       NOT NULL AUTO_INCREMENT,
  code         VARCHAR(30)  NOT NULL,                            -- S2 머리줄 '급여-01'
  title        VARCHAR(200) NOT NULL,                            -- S3/S4 시나리오명 '일할 계산'
  job_family   VARCHAR(20)  NOT NULL,                            -- 직무
  CONSTRAINT pk_scenario PRIMARY KEY (scenario_id),
  CONSTRAINT uq_scenario_code UNIQUE (code),
  -- Intent [핵심 활동] 1 : 급여·회계·영업
  CONSTRAINT chk_scenario_job CHECK (job_family IN ('payroll','accounting','sales'))
);

CREATE TABLE IF NOT EXISTS scenario_version (
  version_id    BIGINT      NOT NULL AUTO_INCREMENT,
  scenario_id   BIGINT      NOT NULL,
  version_no    INTEGER     NOT NULL,                            -- 판 (H2 버전 참조 사슬)
  status        VARCHAR(10) NOT NULL DEFAULT 'draft',            -- 저장 상태는 초안/게시 둘. 게시 차단·이전 판은 유도
  created_by    BIGINT      NOT NULL,
  created_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_by  BIGINT      NULL,
  published_at  TIMESTAMP   NULL,
  CONSTRAINT pk_scenario_version PRIMARY KEY (version_id),
  CONSTRAINT uq_scenario_version UNIQUE (scenario_id, version_no),
  CONSTRAINT fk_version_scenario FOREIGN KEY (scenario_id) REFERENCES scenario (scenario_id),
  CONSTRAINT fk_version_creator FOREIGN KEY (created_by) REFERENCES app_user (user_id),
  CONSTRAINT fk_version_publisher FOREIGN KEY (published_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_version_no CHECK (version_no >= 1),
  CONSTRAINT chk_version_status CHECK (status IN ('draft','published')),
  -- UC1 사후조건: 게시 상태면 게시자·게시 시각이 있다
  CONSTRAINT chk_version_published_meta CHECK (
    (status = 'draft' AND published_at IS NULL AND published_by IS NULL) OR
    (status = 'published' AND published_at IS NOT NULL AND published_by IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS task_candidate (
  candidate_id  BIGINT       NOT NULL AUTO_INCREMENT,
  job_family    VARCHAR(20)  NOT NULL,
  task_name     VARCHAR(100) NOT NULL,                           -- S2 후보 업무(일할 계산 등)
  CONSTRAINT pk_task_candidate PRIMARY KEY (candidate_id),
  CONSTRAINT uq_task_candidate UNIQUE (job_family, task_name),
  CONSTRAINT chk_candidate_job CHECK (job_family IN ('payroll','accounting','sales'))
);

CREATE TABLE IF NOT EXISTS version_task (
  version_task_id  BIGINT NOT NULL AUTO_INCREMENT,
  version_id       BIGINT NOT NULL,
  candidate_id     BIGINT NOT NULL,
  -- BR-OB-01(3~5건)은 다중 행 조건이고 UC1 E1이 '경고'라 DB 제약을 두지 않는다 -> 애플리케이션(§15-4)
  CONSTRAINT pk_version_task PRIMARY KEY (version_task_id),
  CONSTRAINT uq_version_task UNIQUE (version_id, candidate_id),
  CONSTRAINT fk_vt_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id),
  CONSTRAINT fk_vt_candidate FOREIGN KEY (candidate_id) REFERENCES task_candidate (candidate_id)
);

CREATE TABLE IF NOT EXISTS scenario_mission (
  mission_id  BIGINT NOT NULL AUTO_INCREMENT,
  version_id  BIGINT NOT NULL,
  mission_no  INTEGER NOT NULL,                                  -- S4/S5 '미션 1'
  CONSTRAINT pk_scenario_mission PRIMARY KEY (mission_id),
  CONSTRAINT uq_scenario_mission UNIQUE (version_id, mission_no),
  CONSTRAINT fk_mission_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id),
  CONSTRAINT chk_mission_no CHECK (mission_no >= 1)
);

CREATE TABLE IF NOT EXISTS scenario_step (
  step_id           BIGINT        NOT NULL AUTO_INCREMENT,
  mission_id        BIGINT        NOT NULL,
  step_no           INTEGER       NOT NULL,                      -- S2/S4/S5 단계
  version_task_id   BIGINT        NOT NULL,                      -- S2 업무
  step_type         VARCHAR(10)   NOT NULL,                      -- S5 유형(분기/입력 폼/서술)
  model_answer      VARCHAR(4000) NULL,                          -- S2 모범 답안(등록/미등록은 유도)
  rubric_criteria   VARCHAR(4000) NULL,                          -- S2 Rubric(등록/미등록은 유도)
  rubric_max_score  INTEGER       NULL,                          -- S5 '○○ / ○○' 의 분모
  CONSTRAINT pk_scenario_step PRIMARY KEY (step_id),
  CONSTRAINT uq_scenario_step UNIQUE (mission_id, step_no),
  CONSTRAINT fk_step_mission FOREIGN KEY (mission_id) REFERENCES scenario_mission (mission_id),
  CONSTRAINT fk_step_vtask FOREIGN KEY (version_task_id) REFERENCES version_task (version_task_id),
  -- BR-OB-02: 평가 단위 유형은 분기·구조화 폼·서술 셋
  CONSTRAINT chk_step_type CHECK (step_type IN ('branch','form','narrative')),
  -- BR-OB-06: Rubric 은 기준과 배점이 함께 등록된다
  CONSTRAINT chk_step_rubric_pair CHECK (
    (rubric_criteria IS NULL AND rubric_max_score IS NULL) OR
    (rubric_criteria IS NOT NULL AND rubric_max_score IS NOT NULL AND rubric_max_score > 0))
);

CREATE TABLE IF NOT EXISTS step_choice (
  choice_id     BIGINT       NOT NULL AUTO_INCREMENT,
  step_id       BIGINT       NOT NULL,
  label         VARCHAR(200) NOT NULL,                           -- S4 분기 선택지
  next_step_id  BIGINT       NULL,
  is_terminal   BOOLEAN      NOT NULL DEFAULT FALSE,
  CONSTRAINT pk_step_choice PRIMARY KEY (choice_id),
  CONSTRAINT fk_choice_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT fk_choice_next FOREIGN KEY (next_step_id) REFERENCES scenario_step (step_id),
  -- UC1 기본흐름 3 트리 검증[추론]: 종단 선택지는 다음 단계를 갖지 않는다
  CONSTRAINT chk_choice_terminal CHECK (NOT (is_terminal = TRUE AND next_step_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS step_clause_link (
  step_id    BIGINT NOT NULL,
  clause_id  BIGINT NOT NULL,
  CONSTRAINT pk_step_clause_link PRIMARY KEY (step_id, clause_id),
  CONSTRAINT fk_link_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT fk_link_clause FOREIGN KEY (clause_id) REFERENCES sop_clause (clause_id)
);

CREATE TABLE IF NOT EXISTS exception_case (
  case_id      BIGINT        NOT NULL AUTO_INCREMENT,
  version_id   BIGINT        NOT NULL,
  step_id      BIGINT        NULL,
  description  VARCHAR(4000) NOT NULL,                           -- S2 예외 케이스 입력
  CONSTRAINT pk_exception_case PRIMARY KEY (case_id),
  CONSTRAINT fk_case_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id),
  CONSTRAINT fk_case_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id)
);

-- ---------------------------------------------------------------------
-- C 온보딩 과정 편성·배정 (P2 / S3, 쓰기 주체: HR)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum (
  curriculum_id  BIGINT       NOT NULL AUTO_INCREMENT,
  name           VARCHAR(200) NOT NULL,                          -- S3/S6 과정명
  job_family     VARCHAR(20)  NOT NULL,
  created_by     BIGINT       NOT NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_curriculum PRIMARY KEY (curriculum_id),
  CONSTRAINT fk_curriculum_user FOREIGN KEY (created_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_curriculum_job CHECK (job_family IN ('payroll','accounting','sales'))
);

CREATE TABLE IF NOT EXISTS curriculum_item (
  curriculum_id  BIGINT NOT NULL,
  version_id     BIGINT NOT NULL,                                -- 판 고정 참조(H3 -> H2)
  CONSTRAINT pk_curriculum_item PRIMARY KEY (curriculum_id, version_id),
  CONSTRAINT fk_ci_curriculum FOREIGN KEY (curriculum_id) REFERENCES curriculum (curriculum_id),
  CONSTRAINT fk_ci_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id)
);

CREATE TABLE IF NOT EXISTS training_session (
  training_session_id  BIGINT       NOT NULL AUTO_INCREMENT,
  curriculum_id        BIGINT       NOT NULL,
  name                 VARCHAR(200) NOT NULL,                    -- S3 세션명
  CONSTRAINT pk_training_session PRIMARY KEY (training_session_id),
  CONSTRAINT fk_ts_curriculum FOREIGN KEY (curriculum_id) REFERENCES curriculum (curriculum_id)
);

CREATE TABLE IF NOT EXISTS session_assignment (
  assignment_id        BIGINT    NOT NULL AUTO_INCREMENT,
  training_session_id  BIGINT    NOT NULL,
  trainee_id           BIGINT    NOT NULL,
  assigned_by          BIGINT    NOT NULL,
  assigned_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_session_assignment PRIMARY KEY (assignment_id),
  CONSTRAINT uq_session_assignment UNIQUE (training_session_id, trainee_id),
  CONSTRAINT fk_sa_session FOREIGN KEY (training_session_id) REFERENCES training_session (training_session_id),
  CONSTRAINT fk_sa_trainee FOREIGN KEY (trainee_id) REFERENCES app_user (user_id),
  CONSTRAINT fk_sa_assigner FOREIGN KEY (assigned_by) REFERENCES app_user (user_id)
);

-- ---------------------------------------------------------------------
-- D 모의 실습·교정 피드백 (P3a / S4, 쓰기 주체: 신입사원·피드백 엔진)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clone_error_message (
  error_code    VARCHAR(50)   NOT NULL,
  message_text  VARCHAR(1000) NOT NULL,                          -- 실제 프로그램 오류 원문 (BR-OB-04, 데이터는 §18-11)
  CONSTRAINT pk_clone_error_message PRIMARY KEY (error_code)
);

CREATE TABLE IF NOT EXISTS practice_run (
  run_id         BIGINT      NOT NULL AUTO_INCREMENT,
  trainee_id     BIGINT      NOT NULL,
  version_id     BIGINT      NOT NULL,                           -- H4 -> H2 판
  dataset_id     BIGINT      NOT NULL,                           -- H4 -> H1 탑재 데이터셋
  assignment_id  BIGINT      NULL,                               -- 배정분/게시 전체 미확정(§18-9)
  retry_of       BIGINT      NULL,                               -- UC3 A1 재실습 연결
  started_at     TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at       TIMESTAMP   NULL,
  end_kind       VARCHAR(10) NULL,                               -- S5-A 실습 종료/재실습
  -- BR-OB-07: 무제한 반복 — (trainee, version) 에 UNIQUE·횟수 제약을 의도적으로 두지 않는다
  CONSTRAINT pk_practice_run PRIMARY KEY (run_id),
  CONSTRAINT fk_run_trainee FOREIGN KEY (trainee_id) REFERENCES app_user (user_id),
  CONSTRAINT fk_run_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id),
  CONSTRAINT fk_run_dataset FOREIGN KEY (dataset_id) REFERENCES loaded_dataset (dataset_id),
  CONSTRAINT fk_run_assignment FOREIGN KEY (assignment_id) REFERENCES session_assignment (assignment_id),
  CONSTRAINT fk_run_retry FOREIGN KEY (retry_of) REFERENCES practice_run (run_id),
  CONSTRAINT chk_run_end CHECK (
    (ended_at IS NULL AND end_kind IS NULL) OR
    (ended_at IS NOT NULL AND end_kind IN ('finish','retry')))
);

CREATE TABLE IF NOT EXISTS step_attempt (
  attempt_id    BIGINT    NOT NULL AUTO_INCREMENT,
  run_id        BIGINT    NOT NULL,
  step_id       BIGINT    NOT NULL,
  choice_id     BIGINT    NULL,                                  -- S4 분기 선택
  submitted_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_step_attempt PRIMARY KEY (attempt_id),
  CONSTRAINT fk_attempt_run FOREIGN KEY (run_id) REFERENCES practice_run (run_id),
  CONSTRAINT fk_attempt_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT fk_attempt_choice FOREIGN KEY (choice_id) REFERENCES step_choice (choice_id)
);

CREATE TABLE IF NOT EXISTS step_input_value (
  attempt_id   BIGINT        NOT NULL,
  field_key    VARCHAR(100)  NOT NULL,                           -- 클론 필드(구성은 §18-11)
  input_value  VARCHAR(4000) NULL,                               -- S4 입력값·문서
  CONSTRAINT pk_step_input_value PRIMARY KEY (attempt_id, field_key),
  CONSTRAINT fk_input_attempt FOREIGN KEY (attempt_id) REFERENCES step_attempt (attempt_id)
);

CREATE TABLE IF NOT EXISTS validation_error (
  attempt_id  BIGINT       NOT NULL,
  field_key   VARCHAR(100) NOT NULL,
  error_code  VARCHAR(50)  NOT NULL,                             -- 메시지 원문은 카탈로그 조인(유도)
  CONSTRAINT pk_validation_error PRIMARY KEY (attempt_id, field_key, error_code),
  CONSTRAINT fk_verr_attempt FOREIGN KEY (attempt_id) REFERENCES step_attempt (attempt_id),
  CONSTRAINT fk_verr_code FOREIGN KEY (error_code) REFERENCES clone_error_message (error_code)
);

CREATE TABLE IF NOT EXISTS feedback_turn (
  turn_id           BIGINT        NOT NULL AUTO_INCREMENT,
  attempt_id        BIGINT        NOT NULL,
  turn_no           INTEGER       NOT NULL,
  turn_kind         VARCHAR(12)   NOT NULL,                      -- 제출 분석 / 추가 질문(A2) / 재분석(G5)
  question_text     VARCHAR(4000) NULL,                          -- S4 추가 질문 입력
  requested_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at      TIMESTAMP     NULL,
  timed_out         BOOLEAN       NOT NULL DEFAULT FALSE,        -- UC4 E1 (허용 시간 수치 §18-4)
  is_correct        BOOLEAN       NULL,                          -- UC4 A1 정답 처리(유도인데 저장, §2-3 D-14)
  guide_text        VARCHAR(4000) NULL,                          -- 교정 가이드
  next_action_text  VARCHAR(4000) NULL,                          -- 다음 행동 지침
  CONSTRAINT pk_feedback_turn PRIMARY KEY (turn_id),
  CONSTRAINT uq_feedback_turn UNIQUE (attempt_id, turn_no),
  CONSTRAINT fk_turn_attempt FOREIGN KEY (attempt_id) REFERENCES step_attempt (attempt_id),
  CONSTRAINT chk_turn_kind CHECK (turn_kind IN ('submission','question','reanalysis')),
  -- UC4 A2: 추가 질문 턴은 질문 문장이 있다
  CONSTRAINT chk_turn_question CHECK (turn_kind <> 'question' OR question_text IS NOT NULL),
  -- UC4 E1: 시간 초과 턴은 LLM 응답 본문이 없다
  CONSTRAINT chk_turn_timeout CHECK (timed_out = FALSE OR (responded_at IS NULL AND guide_text IS NULL AND next_action_text IS NULL)),
  -- UC4 A1: 정답이면 교정 가이드 없이 조문·지침만
  CONSTRAINT chk_turn_correct CHECK (is_correct IS NULL OR is_correct = FALSE OR guide_text IS NULL)
);

CREATE TABLE IF NOT EXISTS feedback_citation (
  turn_id    BIGINT NOT NULL,
  clause_id  BIGINT NOT NULL,                                    -- LLM 인용 조문(원자료 그대로, G5 판정 입력)
  CONSTRAINT pk_feedback_citation PRIMARY KEY (turn_id, clause_id),
  CONSTRAINT fk_cit_turn FOREIGN KEY (turn_id) REFERENCES feedback_turn (turn_id),
  CONSTRAINT fk_cit_clause FOREIGN KEY (clause_id) REFERENCES sop_clause (clause_id)
);

CREATE TABLE IF NOT EXISTS sandbox_error (
  error_id         BIGINT      NOT NULL AUTO_INCREMENT,
  error_ref_no     VARCHAR(30) NOT NULL,                         -- §12 오류 기록 번호
  run_id           BIGINT      NOT NULL,
  last_attempt_id  BIGINT      NULL,                             -- 보존된 직전 단계 상태(UC3 E3)
  occurred_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_sandbox_error PRIMARY KEY (error_id),
  CONSTRAINT uq_sandbox_error_ref UNIQUE (error_ref_no),
  CONSTRAINT fk_sberr_run FOREIGN KEY (run_id) REFERENCES practice_run (run_id),
  CONSTRAINT fk_sberr_attempt FOREIGN KEY (last_attempt_id) REFERENCES step_attempt (attempt_id)
);

-- ---------------------------------------------------------------------
-- E 미션 채점·이의 (P3b / S5, 쓰기 주체: 채점 서비스·신입사원)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mission_grading (
  grading_id    BIGINT    NOT NULL AUTO_INCREMENT,
  run_id        BIGINT    NOT NULL,
  mission_id    BIGINT    NOT NULL,
  submitted_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- UC3 기본흐름 6 최종 제출
  confirmed_at  TIMESTAMP NULL,                                  -- UC5 기본흐름 5 결과 확인 완료
  -- 채점 상태(정상/미채점/서술 평가 보류/이의 검토 대기)는 저장하지 않는다 -> v_grading_status
  CONSTRAINT pk_mission_grading PRIMARY KEY (grading_id),
  CONSTRAINT uq_mission_grading UNIQUE (run_id, mission_id),
  CONSTRAINT fk_grading_run FOREIGN KEY (run_id) REFERENCES practice_run (run_id),
  CONSTRAINT fk_grading_mission FOREIGN KEY (mission_id) REFERENCES scenario_mission (mission_id),
  CONSTRAINT chk_grading_confirm CHECK (confirmed_at IS NULL OR confirmed_at >= submitted_at)
);

CREATE TABLE IF NOT EXISTS grading_line (
  line_id           BIGINT        NOT NULL AUTO_INCREMENT,
  grading_id        BIGINT        NOT NULL,
  step_id           BIGINT        NOT NULL,
  line_status       VARCHAR(10)   NOT NULL,                      -- 채점됨 / 평가 보류(G7)
  evaluator         VARCHAR(10)   NOT NULL,                      -- 규칙 채점 / LLM 보조
  score             INTEGER       NULL,                          -- S5 점수 분자
  deduction_reason  VARCHAR(1000) NULL,                          -- S5 감점 사유
  basis_clause_id   BIGINT        NULL,                          -- S5 근거 조문
  CONSTRAINT pk_grading_line PRIMARY KEY (line_id),
  CONSTRAINT uq_grading_line UNIQUE (grading_id, step_id),
  CONSTRAINT fk_gl_grading FOREIGN KEY (grading_id) REFERENCES mission_grading (grading_id),
  CONSTRAINT fk_gl_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT fk_gl_clause FOREIGN KEY (basis_clause_id) REFERENCES sop_clause (clause_id),
  CONSTRAINT chk_gl_status CHECK (line_status IN ('scored','withheld')),
  CONSTRAINT chk_gl_evaluator CHECK (evaluator IN ('rule','llm')),
  -- G7/UC5 E2: 평가 보류 행은 점수·사유·조문이 없다 / 채점 행은 점수가 있다
  CONSTRAINT chk_gl_withheld CHECK (
    (line_status = 'withheld' AND score IS NULL AND deduction_reason IS NULL AND basis_clause_id IS NULL) OR
    (line_status = 'scored' AND score IS NOT NULL AND score >= 0)),
  -- BR-OB-02: 평가 보류는 LLM 보조 평가(서술)에서만 생긴다
  CONSTRAINT chk_gl_withheld_llm CHECK (line_status <> 'withheld' OR evaluator = 'llm')
);

CREATE TABLE IF NOT EXISTS appeal (
  appeal_id   BIGINT        NOT NULL AUTO_INCREMENT,
  grading_id  BIGINT        NOT NULL,
  filed_by    BIGINT        NOT NULL,
  filed_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note        VARCHAR(2000) NULL,                                -- UC5 A1 이의 내역
  -- 처리 결과 열은 두지 않는다: 처리 주체·반영 방식 미확정(§18-2)
  CONSTRAINT pk_appeal PRIMARY KEY (appeal_id),
  CONSTRAINT uq_appeal_grading UNIQUE (grading_id),              -- 같은 채점에 중복 신고 방지 [추론]
  CONSTRAINT fk_appeal_grading FOREIGN KEY (grading_id) REFERENCES mission_grading (grading_id),
  CONSTRAINT fk_appeal_user FOREIGN KEY (filed_by) REFERENCES app_user (user_id)
);

-- ---------------------------------------------------------------------
-- F 성과 집계·수료 처리 (P4 / S6, 쓰기 주체: HR·수료증 발급 시스템)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS completion_judgment (
  judgment_id    BIGINT       NOT NULL AUTO_INCREMENT,
  assignment_id  BIGINT       NOT NULL,
  judged_by      BIGINT       NOT NULL,
  judged_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result         VARCHAR(10)  NOT NULL,                          -- S6 수료 판정
  criteria_ref   VARCHAR(100) NULL,                              -- 적용 수료 기준 판 — 기준 미확정이라 비워 둔다(§18-5)
  CONSTRAINT pk_completion_judgment PRIMARY KEY (judgment_id),
  CONSTRAINT fk_cj_assignment FOREIGN KEY (assignment_id) REFERENCES session_assignment (assignment_id),
  CONSTRAINT fk_cj_user FOREIGN KEY (judged_by) REFERENCES app_user (user_id),
  -- G8 판정 결과
  CONSTRAINT chk_cj_result CHECK (result IN ('met','unmet'))
);

CREATE TABLE IF NOT EXISTS judgment_unmet_item (
  judgment_id  BIGINT        NOT NULL,
  item_no      INTEGER       NOT NULL,
  item_text    VARCHAR(1000) NOT NULL,                           -- UC6 E1 미충족 항목
  CONSTRAINT pk_judgment_unmet_item PRIMARY KEY (judgment_id, item_no),
  CONSTRAINT fk_unmet_judgment FOREIGN KEY (judgment_id) REFERENCES completion_judgment (judgment_id)
);

CREATE TABLE IF NOT EXISTS certificate_issue (
  issue_id        BIGINT        NOT NULL AUTO_INCREMENT,
  judgment_id     BIGINT        NOT NULL,
  attempted_by    BIGINT        NOT NULL,
  attempted_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result          VARCHAR(10)   NOT NULL,                        -- 발급 완료 / 발급 실패(G9)
  external_ref    VARCHAR(200)  NULL,                            -- 발급 시스템 회신 번호(연동 방식 §18-12)
  failure_detail  VARCHAR(1000) NULL,
  CONSTRAINT pk_certificate_issue PRIMARY KEY (issue_id),
  CONSTRAINT fk_ci_judgment FOREIGN KEY (judgment_id) REFERENCES completion_judgment (judgment_id),
  CONSTRAINT fk_ci_user FOREIGN KEY (attempted_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_ci_result CHECK (result IN ('issued','failed')),
  CONSTRAINT chk_ci_failure CHECK (result = 'failed' OR failure_detail IS NULL)
);

-- ---------------------------------------------------------------------
-- G 공통 추적 : 게이트 이벤트(1급 엔티티)·요청
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gate_event (
  event_id      BIGINT        NOT NULL AUTO_INCREMENT,
  gate_code     CHAR(2)       NOT NULL,
  subject_type  VARCHAR(30)   NOT NULL,                          -- 다형 참조(FK 불가) -> §15-3 점검 쿼리
  subject_id    BIGINT        NOT NULL,
  detail        VARCHAR(1000) NULL,                              -- 예: G2 미연결 단계 '2, 3'
  raised_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cleared_at    TIMESTAMP     NULL,
  cleared_by    BIGINT        NULL,                              -- 엔진·외부 해제(G5·G9)는 NULL 가능
  -- GENERATED: 열린 이벤트만 1, 해제되면 NULL -> UNIQUE 가 '열린 이벤트 1건'만 강제(NULL 은 중복 허용)
  open_flag     SMALLINT GENERATED ALWAYS AS (CASE WHEN cleared_at IS NULL THEN 1 ELSE NULL END) STORED,
  CONSTRAINT pk_gate_event PRIMARY KEY (event_id),
  CONSTRAINT fk_ge_gate FOREIGN KEY (gate_code) REFERENCES gate_def (gate_code),
  CONSTRAINT fk_ge_user FOREIGN KEY (cleared_by) REFERENCES app_user (user_id),
  CONSTRAINT uq_ge_open UNIQUE (gate_code, subject_type, subject_id, open_flag),
  CONSTRAINT chk_ge_clear_order CHECK (cleared_at IS NULL OR cleared_at >= raised_at),
  -- SD_01 §9: 게이트별 판정 대상은 하나로 고정
  CONSTRAINT chk_ge_subject CHECK (
    (gate_code = 'G0' AND subject_type = 'transform_run') OR
    (gate_code = 'G1' AND subject_type = 'intake_batch') OR
    (gate_code = 'G2' AND subject_type = 'scenario_version') OR
    (gate_code = 'G3' AND subject_type = 'auth_attempt') OR
    (gate_code = 'G4' AND subject_type = 'step_attempt') OR
    (gate_code = 'G5' AND subject_type = 'feedback_turn') OR
    (gate_code = 'G6' AND subject_type = 'mission_grading') OR
    (gate_code = 'G7' AND subject_type = 'grading_line') OR
    (gate_code = 'G8' AND subject_type = 'completion_judgment') OR
    (gate_code = 'G9' AND subject_type = 'certificate_issue')),
  -- SD_01 §9 G7: 해제 주체 없음(벽) -> 해제 기록 자체를 막는다
  CONSTRAINT chk_ge_g7_wall CHECK (gate_code <> 'G7' OR cleared_at IS NULL)
);

CREATE TABLE IF NOT EXISTS work_request (
  request_id     BIGINT      NOT NULL AUTO_INCREMENT,
  event_id       BIGINT      NOT NULL,
  request_kind   VARCHAR(30) NOT NULL,
  target_role    VARCHAR(20) NOT NULL,                           -- S0 작업 목록 수신 역할
  target_user    BIGINT      NULL,                               -- G8 추가 실습은 특정 신입사원
  requested_by   BIGINT      NOT NULL,
  requested_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 처리 완료 상태는 저장하지 않는다: 연결 게이트 이벤트 해제가 곧 처리(유도)
  CONSTRAINT pk_work_request PRIMARY KEY (request_id),
  CONSTRAINT uq_work_request UNIQUE (event_id, request_kind),    -- C2 B형 중복 발송 방지
  CONSTRAINT fk_wr_event FOREIGN KEY (event_id) REFERENCES gate_event (event_id),
  CONSTRAINT fk_wr_target FOREIGN KEY (target_user) REFERENCES app_user (user_id),
  CONSTRAINT fk_wr_requester FOREIGN KEY (requested_by) REFERENCES app_user (user_id),
  -- U2 요청형 게이트 G1·G3·G6·G8 만 요청을 만든다 (G7 은 수신 주체 없음)
  CONSTRAINT chk_wr_kind CHECK (request_kind IN ('infosec_rereview','access_check','rubric_register','extra_practice')),
  CONSTRAINT chk_wr_role CHECK (target_role IN ('trainee','expert','hr','it','admin'))
);

-- ---------------------------------------------------------------------
-- 인덱스 (FK 자동 인덱스 외 조회 경로용)
-- ---------------------------------------------------------------------
-- [DBMS] CREATE INDEX IF NOT EXISTS 는 비표준(멱등 목적)
CREATE INDEX IF NOT EXISTS ix_auth_subject_time ON auth_attempt (sso_subject, attempted_at);
CREATE INDEX IF NOT EXISTS ix_version_status ON scenario_version (scenario_id, status, version_no);
CREATE INDEX IF NOT EXISTS ix_run_trainee ON practice_run (trainee_id, version_id);
CREATE INDEX IF NOT EXISTS ix_attempt_run_step ON step_attempt (run_id, step_id);
CREATE INDEX IF NOT EXISTS ix_cj_assignment_time ON completion_judgment (assignment_id, judged_at);
CREATE INDEX IF NOT EXISTS ix_issue_judgment_time ON certificate_issue (judgment_id, attempted_at);
CREATE INDEX IF NOT EXISTS ix_ge_subject ON gate_event (subject_type, subject_id);
CREATE INDEX IF NOT EXISTS ix_ge_open ON gate_event (gate_code, open_flag);

-- ---------------------------------------------------------------------
-- 트리거 — CHECK 로 표현할 수 없는 다중 행·시점 의존 규칙
-- [DBMS] 트리거 본문은 SQL/PSM 의 MariaDB 방언(DELIMITER, SIGNAL). 표준 SQL 에 이식 가능한 공통 문법이 없다.
-- ---------------------------------------------------------------------
DELIMITER //

-- BR-OB-05 · G0 · G1: 점검 전건 통과 + 보안성 검토 통과 회차만 탑재
DROP TRIGGER IF EXISTS trg_loaded_dataset_bi //
CREATE TRIGGER trg_loaded_dataset_bi BEFORE INSERT ON loaded_dataset FOR EACH ROW
BEGIN
  IF (SELECT batch_id FROM transform_run WHERE run_id = NEW.run_id) <> NEW.batch_id
     OR (SELECT batch_id FROM infosec_review WHERE review_id = NEW.review_id) <> NEW.batch_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-05: run/review must belong to the batch';
  END IF;
  IF (SELECT COUNT(*) FROM residual_check WHERE run_id = NEW.run_id) = 0
     OR EXISTS (SELECT 1 FROM residual_check WHERE run_id = NEW.run_id AND result <> 'pass') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G0: residual sensitive data or unchecked run';
  END IF;
  IF (SELECT result FROM infosec_review WHERE review_id = NEW.review_id) <> 'pass' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G1: infosec review not passed';
  END IF;
END //

-- G2 · BR-OB-03 · BR-OB-02 · BR-OB-09: 게시 전환 판정과 게시 판 되돌리기 금지
DROP TRIGGER IF EXISTS trg_version_bu //
CREATE TRIGGER trg_version_bu BEFORE UPDATE ON scenario_version FOR EACH ROW
BEGIN
  IF OLD.status = 'published' AND (NEW.status <> 'published' OR NEW.version_no <> OLD.version_no) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: published version is immutable; create a new version';
  END IF;
  IF OLD.status = 'draft' AND NEW.status = 'published' THEN
    IF NOT EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
                   WHERE m.version_id = NEW.version_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G2: version has no steps';
    END IF;
    IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
               WHERE m.version_id = NEW.version_id
                 AND NOT EXISTS (SELECT 1 FROM step_clause_link l WHERE l.step_id = s.step_id)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G2: step without SOP clause link (BR-OB-03)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
                   WHERE m.version_id = NEW.version_id AND s.step_type <> 'narrative') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-02: narrative-only version cannot be published';
    END IF;
  END IF;
END //

-- BR-OB-09: 게시된 판의 단계·조문 연결은 바꾸지 않는다(갱신은 새 판으로)
DROP TRIGGER IF EXISTS trg_step_bu //
CREATE TRIGGER trg_step_bu BEFORE UPDATE ON scenario_step FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_mission m JOIN scenario_version v ON v.version_id = m.version_id
             WHERE m.mission_id = OLD.mission_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: step of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_step_bd //
CREATE TRIGGER trg_step_bd BEFORE DELETE ON scenario_step FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_mission m JOIN scenario_version v ON v.version_id = m.version_id
             WHERE m.mission_id = OLD.mission_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: step of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_link_bi //
CREATE TRIGGER trg_link_bi BEFORE INSERT ON step_clause_link FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id
             WHERE s.step_id = NEW.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: clause link of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_link_bd //
CREATE TRIGGER trg_link_bd BEFORE DELETE ON step_clause_link FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id
             WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: clause link of published version is immutable';
  END IF;
END //

-- H2: 신규 실습은 현재 게시 판으로만 시작한다 (이전 판·초안 제외)
DROP TRIGGER IF EXISTS trg_run_bi //
CREATE TRIGGER trg_run_bi BEFORE INSERT ON practice_run FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM v_current_version c WHERE c.version_id = NEW.version_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H2: practice must start on the current published version';
  END IF;
END //

-- H4 판 정합: 단계는 실습 판에 속하고, 선택지는 그 단계의 것이다
DROP TRIGGER IF EXISTS trg_attempt_bi //
CREATE TRIGGER trg_attempt_bi BEFORE INSERT ON step_attempt FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
                 JOIN practice_run r ON r.version_id = m.version_id
                 WHERE s.step_id = NEW.step_id AND r.run_id = NEW.run_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H4: step does not belong to the run version';
  END IF;
  IF NEW.choice_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM step_choice c WHERE c.choice_id = NEW.choice_id AND c.step_id = NEW.step_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H4: choice does not belong to the step';
  END IF;
END //

-- G4 · BR-OB-04: 유효성 위반이 남은 제출에는 피드백 분석을 만들지 않는다
DROP TRIGGER IF EXISTS trg_feedback_bi //
CREATE TRIGGER trg_feedback_bi BEFORE INSERT ON feedback_turn FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM validation_error e WHERE e.attempt_id = NEW.attempt_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G4: attempt has validation errors';
  END IF;
END //

-- 채점 대상 미션은 실습 판에 속한다
DROP TRIGGER IF EXISTS trg_grading_bi //
CREATE TRIGGER trg_grading_bi BEFORE INSERT ON mission_grading FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM scenario_mission m JOIN practice_run r ON r.version_id = m.version_id
                 WHERE m.mission_id = NEW.mission_id AND r.run_id = NEW.run_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H4: mission does not belong to the run version';
  END IF;
END //

-- BR-OB-06 · G6 · BR-OB-03 · G7: Rubric 등록 단계만 채점, 배점 이내, 근거 조문은 연결 조문, 보류는 서술만
DROP TRIGGER IF EXISTS trg_grading_line_bi //
CREATE TRIGGER trg_grading_line_bi BEFORE INSERT ON grading_line FOR EACH ROW
BEGIN
  DECLARE v_max INTEGER;
  DECLARE v_type VARCHAR(10);
  IF NOT EXISTS (SELECT 1 FROM scenario_step s JOIN mission_grading g ON g.mission_id = s.mission_id
                 WHERE s.step_id = NEW.step_id AND g.grading_id = NEW.grading_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H4: step does not belong to the graded mission';
  END IF;
  IF EXISTS (SELECT 1 FROM mission_grading g JOIN scenario_step s ON s.mission_id = g.mission_id
             WHERE g.grading_id = NEW.grading_id AND s.rubric_criteria IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G6/BR-OB-06: mission rubric not fully registered';
  END IF;
  SELECT rubric_max_score, step_type INTO v_max, v_type FROM scenario_step WHERE step_id = NEW.step_id;
  IF NEW.score IS NOT NULL AND NEW.score > v_max THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-06: score exceeds rubric max';
  END IF;
  IF NEW.line_status = 'withheld' AND v_type <> 'narrative' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G7: only narrative items can be withheld';
  END IF;
  IF NEW.basis_clause_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM step_clause_link l WHERE l.step_id = NEW.step_id AND l.clause_id = NEW.basis_clause_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-03: basis clause is not linked to the step';
  END IF;
END //

-- G8 · G9: 최신 판정이 충족일 때만 발급 시도, 발급 완료 후 재발급 금지
DROP TRIGGER IF EXISTS trg_issue_bi //
CREATE TRIGGER trg_issue_bi BEFORE INSERT ON certificate_issue FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM v_latest_judgment j WHERE j.judgment_id = NEW.judgment_id AND j.result = 'met') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G8: latest judgment is not met';
  END IF;
  IF EXISTS (SELECT 1 FROM certificate_issue c WHERE c.judgment_id = NEW.judgment_id AND c.result = 'issued') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'G9: certificate already issued';
  END IF;
END //

DELIMITER ;

-- ---------------------------------------------------------------------
-- 뷰 — 유도 속성과 단일 판정 지점
-- (트리거가 v_current_version·v_latest_judgment 를 참조하지만 MariaDB 는 실행 시점에 해석하므로
--  뷰를 뒤에 만들어도 된다. 다른 DBMS 에서는 뷰를 트리거보다 먼저 두라.) [DBMS]
-- ---------------------------------------------------------------------

-- 마스킹 뷰: 사용자 이름·계정은 이 뷰로만 화면에 나간다 (U6 · SD_02 §4-2)
-- [DBMS] CONCAT·SUBSTRING_INDEX 는 MariaDB 함수(표준 || 는 MariaDB 기본 모드에서 OR)
CREATE OR REPLACE VIEW v_user_public AS
SELECT u.user_id,
       CONCAT(SUBSTRING(u.display_name FROM 1 FOR 1), '**')               AS display_name_masked,
       CONCAT('***@***.', SUBSTRING_INDEX(u.sso_login_id, '.', -1))       AS login_id_masked,
       u.job_family
FROM app_user u;

-- H1 노출 단일 지점: 탑재된 회차의 변환 값만 샌드박스에 나간다 (BR-OB-05)
CREATE OR REPLACE VIEW v_loaded_value AS
SELECT d.dataset_id, f.field_name, v.record_no, v.transformed_value, v.applied_treatment
FROM loaded_dataset d
JOIN masked_value v ON v.run_id = d.run_id
JOIN intake_field f ON f.field_id = v.field_id;

-- S1 C5 탑재 상태 (G0·G1 판정 포함)
CREATE OR REPLACE VIEW v_intake_status AS
WITH last_run AS (
  SELECT r.batch_id, r.run_id,
         ROW_NUMBER() OVER (PARTITION BY r.batch_id ORDER BY r.run_no DESC) AS rn
  FROM transform_run r),
last_review AS (
  SELECT i.batch_id, i.result,
         ROW_NUMBER() OVER (PARTITION BY i.batch_id ORDER BY i.reviewed_at DESC, i.review_id DESC) AS rn
  FROM infosec_review i)
SELECT b.batch_id, b.batch_code, lr.run_id AS last_run_id,
       CASE
         WHEN d.dataset_id IS NOT NULL THEN 'loaded'
         WHEN rv.result = 'fail' THEN 'held_g1'
         WHEN lr.run_id IS NULL THEN 'transforming'
         WHEN EXISTS (SELECT 1 FROM residual_check c WHERE c.run_id = lr.run_id AND c.result = 'residual') THEN 'blocked_g0'
         WHEN EXISTS (SELECT 1 FROM residual_check c WHERE c.run_id = lr.run_id) THEN 'awaiting_approval'
         ELSE 'transforming'
       END AS intake_status
FROM intake_batch b
LEFT JOIN last_run lr ON lr.batch_id = b.batch_id AND lr.rn = 1
LEFT JOIN last_review rv ON rv.batch_id = b.batch_id AND rv.rn = 1
LEFT JOIN loaded_dataset d ON d.batch_id = b.batch_id;

-- 현재 게시 판: 시나리오별 최고 게시 판. 그보다 낮은 게시 판이 '이전 판'
CREATE OR REPLACE VIEW v_current_version AS
SELECT v.scenario_id, v.version_id, v.version_no
FROM scenario_version v
WHERE v.status = 'published'
  AND v.version_no = (SELECT MAX(v2.version_no) FROM scenario_version v2
                      WHERE v2.scenario_id = v.scenario_id AND v2.status = 'published');

-- S2·S3 판 표시 상태: 초안 / 게시 차단(G2) / 게시 / 이전 판
CREATE OR REPLACE VIEW v_version_display AS
SELECT v.version_id, v.scenario_id, s.code, s.title, s.job_family, v.version_no,
       CASE
         WHEN v.status = 'published' AND c.version_id IS NOT NULL THEN 'published'
         WHEN v.status = 'published' THEN 'superseded'
         WHEN EXISTS (SELECT 1 FROM scenario_step st JOIN scenario_mission m ON m.mission_id = st.mission_id
                      WHERE m.version_id = v.version_id
                        AND NOT EXISTS (SELECT 1 FROM step_clause_link l WHERE l.step_id = st.step_id))
           THEN 'publish_blocked_g2'
         ELSE 'draft'
       END AS display_status,
       (SELECT COUNT(*) FROM version_task t WHERE t.version_id = v.version_id) AS selected_task_count
FROM scenario_version v
JOIN scenario s ON s.scenario_id = v.scenario_id
LEFT JOIN v_current_version c ON c.version_id = v.version_id;

-- S2 시나리오 트리 행: 분기 수·조문 연결·모범 답안/Rubric 등록·트리 검증
CREATE OR REPLACE VIEW v_step_authoring AS
SELECT m.version_id, m.mission_no, st.step_id, st.step_no, tc.task_name, st.step_type,
       (SELECT COUNT(*) FROM step_choice ch WHERE ch.step_id = st.step_id)                         AS branch_count,
       (SELECT COUNT(*) FROM step_clause_link l WHERE l.step_id = st.step_id)                      AS linked_clause_count,
       CASE WHEN st.model_answer IS NULL THEN 0 ELSE 1 END                                         AS model_answer_registered,
       CASE WHEN st.rubric_criteria IS NULL THEN 0 ELSE 1 END                                      AS rubric_registered,
       (SELECT COUNT(*) FROM step_choice ch
         WHERE ch.step_id = st.step_id AND ch.next_step_id IS NULL AND ch.is_terminal = FALSE)     AS dangling_branch_count
FROM scenario_step st
JOIN scenario_mission m ON m.mission_id = st.mission_id
JOIN version_task vt ON vt.version_task_id = st.version_task_id
JOIN task_candidate tc ON tc.candidate_id = vt.candidate_id;

-- G6 판정 입력: 미션의 Rubric 완비 여부
CREATE OR REPLACE VIEW v_mission_rubric AS
SELECT m.mission_id, m.version_id, m.mission_no,
       CASE WHEN EXISTS (SELECT 1 FROM scenario_step s WHERE s.mission_id = m.mission_id AND s.rubric_criteria IS NULL)
            THEN 0 ELSE 1 END AS rubric_complete
FROM scenario_mission m;

-- G5 판정 단일 지점: 인용 조문이 모두 연결 조문이고 1건 이상이어야 'matched'
CREATE OR REPLACE VIEW v_feedback_display AS
SELECT b.turn_id, b.attempt_id, b.turn_no, b.turn_kind, b.outcome,
       CASE WHEN b.outcome = 'matched' THEN b.guide_text END       AS guide_text_shown,
       CASE WHEN b.outcome = 'matched' THEN b.next_action_text END AS next_action_shown,
       CASE WHEN b.outcome = 'matched' THEN b.is_correct END       AS is_correct_shown
FROM (
  SELECT t.turn_id, t.attempt_id, t.turn_no, t.turn_kind, t.guide_text, t.next_action_text, t.is_correct,
         CASE
           WHEN t.timed_out = TRUE THEN 'timeout'
           WHEN t.responded_at IS NULL THEN 'waiting'
           WHEN NOT EXISTS (SELECT 1 FROM feedback_citation c WHERE c.turn_id = t.turn_id) THEN 'mismatch'
           WHEN EXISTS (SELECT 1 FROM feedback_citation c
                        WHERE c.turn_id = t.turn_id
                          AND NOT EXISTS (SELECT 1 FROM step_clause_link l
                                          WHERE l.step_id = a.step_id AND l.clause_id = c.clause_id)) THEN 'mismatch'
           ELSE 'matched'
         END AS outcome
  FROM feedback_turn t
  JOIN step_attempt a ON a.attempt_id = t.attempt_id
) b;

-- S5·S6 C5 채점 상태 단일 지점
CREATE OR REPLACE VIEW v_grading_status AS
SELECT g.grading_id, g.run_id, g.mission_id, g.confirmed_at,
       CASE
         WHEN mr.rubric_complete = 0 THEN 'ungraded_g6'
         WHEN NOT EXISTS (SELECT 1 FROM grading_line l WHERE l.grading_id = g.grading_id) THEN 'grading'
         WHEN EXISTS (SELECT 1 FROM grading_line l WHERE l.grading_id = g.grading_id AND l.line_status = 'withheld')
           THEN 'narrative_withheld_g7'
         ELSE 'normal'
       END AS grading_status,
       CASE WHEN EXISTS (SELECT 1 FROM appeal a WHERE a.grading_id = g.grading_id) THEN 1 ELSE 0 END AS appeal_pending,
       CASE
         WHEN EXISTS (SELECT 1 FROM appeal a WHERE a.grading_id = g.grading_id) THEN 'appeal_pending'
         WHEN mr.rubric_complete = 0 THEN 'ungraded_g6'
         WHEN NOT EXISTS (SELECT 1 FROM grading_line l WHERE l.grading_id = g.grading_id) THEN 'grading'
         WHEN EXISTS (SELECT 1 FROM grading_line l WHERE l.grading_id = g.grading_id AND l.line_status = 'withheld')
           THEN 'narrative_withheld_g7'
         ELSE 'normal'
       END AS display_status
FROM mission_grading g
JOIN v_mission_rubric mr ON mr.mission_id = g.mission_id;

-- S3 H3 무효 조건[추론]: 커리큘럼에 현재 게시 판이 아닌 판이 있는가
CREATE OR REPLACE VIEW v_curriculum_validity AS
SELECT ci.curriculum_id, ci.version_id, vd.display_status,
       CASE WHEN vd.display_status = 'published' THEN 1 ELSE 0 END AS item_valid
FROM curriculum_item ci
JOIN v_version_display vd ON vd.version_id = ci.version_id;

-- 최신 수료 판정 (재판정 이력 중 마지막)
CREATE OR REPLACE VIEW v_latest_judgment AS
SELECT x.judgment_id, x.assignment_id, x.result, x.judged_at
FROM (SELECT j.*, ROW_NUMBER() OVER (PARTITION BY j.assignment_id ORDER BY j.judged_at DESC, j.judgment_id DESC) AS rn
      FROM completion_judgment j) x
WHERE x.rn = 1;

-- S6 KPI 행: 이수 시나리오·채점 상태 분해·수료 판정·발급 상태 (KPI 정의 미확정 — 잠정 산식 §2-3)
CREATE OR REPLACE VIEW v_assignment_kpi AS
SELECT sa.assignment_id, sa.trainee_id, ts.curriculum_id,
       (SELECT COUNT(DISTINCT r.version_id) FROM practice_run r
         JOIN curriculum_item ci ON ci.version_id = r.version_id AND ci.curriculum_id = ts.curriculum_id
         WHERE r.assignment_id = sa.assignment_id AND r.ended_at IS NOT NULL)                  AS done_scenarios,
       (SELECT COUNT(*) FROM curriculum_item ci WHERE ci.curriculum_id = ts.curriculum_id)     AS total_scenarios,
       (SELECT COUNT(*) FROM v_grading_status gs JOIN practice_run r ON r.run_id = gs.run_id
         WHERE r.assignment_id = sa.assignment_id AND gs.grading_status = 'normal')            AS cnt_normal,
       (SELECT COUNT(*) FROM v_grading_status gs JOIN practice_run r ON r.run_id = gs.run_id
         WHERE r.assignment_id = sa.assignment_id AND gs.grading_status = 'ungraded_g6')       AS cnt_ungraded,
       (SELECT COUNT(*) FROM v_grading_status gs JOIN practice_run r ON r.run_id = gs.run_id
         WHERE r.assignment_id = sa.assignment_id AND gs.grading_status = 'narrative_withheld_g7') AS cnt_withheld,
       (SELECT COUNT(*) FROM v_grading_status gs JOIN practice_run r ON r.run_id = gs.run_id
         WHERE r.assignment_id = sa.assignment_id AND gs.appeal_pending = 1)                   AS cnt_appeal,
       COALESCE(lj.result, 'not_judged')                                                       AS judgment_status,
       CASE
         WHEN lj.judgment_id IS NULL THEN 'not_judged'
         WHEN lj.result = 'unmet' THEN 'unmet_g8'
         WHEN EXISTS (SELECT 1 FROM certificate_issue c WHERE c.judgment_id = lj.judgment_id AND c.result = 'issued') THEN 'issued'
         WHEN EXISTS (SELECT 1 FROM certificate_issue c WHERE c.judgment_id = lj.judgment_id) THEN 'failed_g9'
         ELSE 'met_not_issued'
       END                                                                                     AS issue_status
FROM session_assignment sa
JOIN training_session ts ON ts.training_session_id = sa.training_session_id
LEFT JOIN v_latest_judgment lj ON lj.assignment_id = sa.assignment_id;

-- 게이트 판정 단일 지점: 지금 막혀 있는 대상 전부 (화면 C2·C4 와 gate_event 기록의 유일한 근거)
CREATE OR REPLACE VIEW v_gate_judgment AS
SELECT 'G0' AS gate_code, 'transform_run' AS subject_type, s.last_run_id AS subject_id
  FROM v_intake_status s WHERE s.intake_status = 'blocked_g0'
UNION ALL
SELECT 'G1', 'intake_batch', s.batch_id FROM v_intake_status s WHERE s.intake_status = 'held_g1'
UNION ALL
SELECT 'G2', 'scenario_version', v.version_id FROM v_version_display v WHERE v.display_status = 'publish_blocked_g2'
UNION ALL
SELECT 'G3', 'auth_attempt', x.auth_id
  FROM (SELECT a.auth_id, a.result,
               ROW_NUMBER() OVER (PARTITION BY a.sso_subject ORDER BY a.attempted_at DESC, a.auth_id DESC) AS rn
        FROM auth_attempt a) x
  WHERE x.rn = 1 AND x.result = 'fail'
UNION ALL
SELECT DISTINCT 'G4', 'step_attempt', e.attempt_id FROM validation_error e
UNION ALL
SELECT 'G5', 'feedback_turn', f.turn_id FROM v_feedback_display f WHERE f.outcome = 'mismatch'
UNION ALL
SELECT 'G6', 'mission_grading', g.grading_id FROM v_grading_status g WHERE g.grading_status = 'ungraded_g6'
UNION ALL
SELECT 'G7', 'grading_line', l.line_id FROM grading_line l WHERE l.line_status = 'withheld'
UNION ALL
SELECT 'G8', 'completion_judgment', j.judgment_id FROM v_latest_judgment j WHERE j.result = 'unmet'
UNION ALL
SELECT 'G9', 'certificate_issue', x.issue_id
  FROM (SELECT c.issue_id, c.judgment_id, c.result,
               ROW_NUMBER() OVER (PARTITION BY c.judgment_id ORDER BY c.attempted_at DESC, c.issue_id DESC) AS rn
        FROM certificate_issue c) x
  WHERE x.rn = 1 AND x.result = 'failed';

-- 다형 참조 주기 점검: 대상 행이 없는 게이트 이벤트(0건이어야 정상)
CREATE OR REPLACE VIEW v_gate_event_orphan AS
SELECT e.event_id, e.gate_code, e.subject_type, e.subject_id
FROM gate_event e
WHERE (e.subject_type = 'transform_run'       AND NOT EXISTS (SELECT 1 FROM transform_run t       WHERE t.run_id = e.subject_id))
   OR (e.subject_type = 'intake_batch'        AND NOT EXISTS (SELECT 1 FROM intake_batch t        WHERE t.batch_id = e.subject_id))
   OR (e.subject_type = 'scenario_version'    AND NOT EXISTS (SELECT 1 FROM scenario_version t    WHERE t.version_id = e.subject_id))
   OR (e.subject_type = 'auth_attempt'        AND NOT EXISTS (SELECT 1 FROM auth_attempt t        WHERE t.auth_id = e.subject_id))
   OR (e.subject_type = 'step_attempt'        AND NOT EXISTS (SELECT 1 FROM step_attempt t        WHERE t.attempt_id = e.subject_id))
   OR (e.subject_type = 'feedback_turn'       AND NOT EXISTS (SELECT 1 FROM feedback_turn t       WHERE t.turn_id = e.subject_id))
   OR (e.subject_type = 'mission_grading'     AND NOT EXISTS (SELECT 1 FROM mission_grading t     WHERE t.grading_id = e.subject_id))
   OR (e.subject_type = 'grading_line'        AND NOT EXISTS (SELECT 1 FROM grading_line t        WHERE t.line_id = e.subject_id))
   OR (e.subject_type = 'completion_judgment' AND NOT EXISTS (SELECT 1 FROM completion_judgment t WHERE t.judgment_id = e.subject_id))
   OR (e.subject_type = 'certificate_issue'   AND NOT EXISTS (SELECT 1 FROM certificate_issue t   WHERE t.issue_id = e.subject_id));

-- ---------------------------------------------------------------------
-- 기준 데이터 — 게이트 정의 (SD_01 §9 · SD_02 §11 표준 문구, 원문 그대로)
-- ---------------------------------------------------------------------
INSERT INTO gate_def (gate_code, gate_name, process_step, subject_type, release_type, standard_message)
SELECT x.c, x.n, x.p, x.s, x.r, x.m FROM (
  SELECT 'G0' AS c, '잔존 민감정보 검출' AS n, '0.3' AS p, 'transform_run' AS s, 'A' AS r, '변환 데이터에 민감정보가 남아 있어 탑재할 수 없습니다' AS m
  UNION ALL SELECT 'G1','보안성 검토 미통과','0.4','intake_batch','B','보안성 검토를 통과하지 않아 탑재가 보류되었습니다'
  UNION ALL SELECT 'G2','SOP 조문 미연결 단계','1.6','scenario_version','A','SOP 조문이 연결되지 않은 단계가 있어 게시할 수 없습니다'
  UNION ALL SELECT 'G3','SSO 인증 실패','3.1','auth_attempt','A','사내 인증 시스템(SSO) 인증에 실패해 진입이 거부되었습니다'
  UNION ALL SELECT 'G4','입력 유효성 위반','3.3','step_attempt','A','입력값이 검증 규칙을 위반해 단계를 제출할 수 없습니다'
  UNION ALL SELECT 'G5','인용 조문 불일치','3.7','feedback_turn','C','근거 조문을 확인할 수 없어 AI 응답을 표시하지 않습니다'
  UNION ALL SELECT 'G6','Rubric 미등록','3.9','mission_grading','B','이 미션은 Rubric이 등록되지 않아 채점하지 않았습니다'
  UNION ALL SELECT 'G7','서술 보조 평가 실패','3.11','grading_line','D','서술 항목은 평가 보류 상태이며 객관 항목 점수만 표시합니다'
  UNION ALL SELECT 'G8','수료 기준 미충족','4.2','completion_judgment','B','수료 기준을 충족하지 않아 수료증을 발급할 수 없습니다'
  UNION ALL SELECT 'G9','발급 연동 실패','4.3','certificate_issue','C','수료증 발급 시스템 연동에 실패해 재시도 대상으로 표시했습니다'
) x
WHERE NOT EXISTS (SELECT 1 FROM gate_def g WHERE g.gate_code = x.c);