-- T011: data-model.md 추가 테이블 (002 에서 만든 user_role_audit·expert_job·holiday 외 나머지)
-- 파일 번호: tasks.md 는 002_new_tables 로 적었으나 002·003 이 이미 적용되어 004 로 둔다.

-- M03 AI 공급원 보안성 검토 (FR-055). 기록은 보안 담당자만(서비스), 추가만 가능(트리거)
CREATE TABLE IF NOT EXISTS llm_provider_review (
  review_id     BIGINT       NOT NULL AUTO_INCREMENT,
  provider_key  VARCHAR(50)  NOT NULL,
  result        VARCHAR(10)  NOT NULL,
  doc_no        VARCHAR(100) NOT NULL,
  reviewed_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by   BIGINT       NOT NULL,
  CONSTRAINT pk_llm_provider_review PRIMARY KEY (review_id),
  CONSTRAINT fk_lpr_user FOREIGN KEY (recorded_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_lpr_result CHECK (result IN ('pass','fail')),
  CONSTRAINT chk_lpr_doc CHECK (CHAR_LENGTH(TRIM(doc_no)) > 0)
);
CREATE INDEX IF NOT EXISTS ix_lpr_provider ON llm_provider_review (provider_key, reviewed_at);

-- M05 클론 화면 정의: 판에 귀속 (FR-026, FR-046, F7)
CREATE TABLE IF NOT EXISTS clone_screen (
  version_id    BIGINT       NOT NULL,
  screen_key    VARCHAR(50)  NOT NULL,
  program_name  VARCHAR(100) NOT NULL,
  title         VARCHAR(200) NOT NULL,
  CONSTRAINT pk_clone_screen PRIMARY KEY (version_id, screen_key),
  CONSTRAINT fk_cs_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id)
);

CREATE TABLE IF NOT EXISTS clone_field (
  version_id          BIGINT        NOT NULL,
  screen_key          VARCHAR(50)   NOT NULL,
  field_key           VARCHAR(100)  NOT NULL,
  sort_no             INTEGER       NOT NULL DEFAULT 1,
  label               VARCHAR(200)  NOT NULL,
  field_type          VARCHAR(10)   NOT NULL,
  rule                VARCHAR(1000) NULL,          -- 선언형 규칙 JSON {required,numeric,min,max,pattern,date}
  error_code          VARCHAR(50)   NULL,          -- 위반 시 보일 오류 원문
  dataset_field_name  VARCHAR(100)  NULL,          -- 탑재 데이터 표시용 항목명
  CONSTRAINT pk_clone_field PRIMARY KEY (version_id, screen_key, field_key),
  CONSTRAINT fk_cf_screen FOREIGN KEY (version_id, screen_key) REFERENCES clone_screen (version_id, screen_key),
  CONSTRAINT fk_cf_error FOREIGN KEY (error_code) REFERENCES clone_error_message (error_code),
  CONSTRAINT chk_cf_type CHECK (field_type IN ('text','number','date','select','textarea','readonly'))
);

-- M10 전문가 확정: 선착순 단일 확정(UNIQUE), 추가만 가능 (FR-063, FR-064)
CREATE TABLE IF NOT EXISTS expert_resolution (
  resolution_id    BIGINT        NOT NULL AUTO_INCREMENT,
  line_id          BIGINT        NULL,
  appeal_id        BIGINT        NULL,
  decision         VARCHAR(10)   NOT NULL,
  score            INTEGER       NULL,
  basis_clause_id  BIGINT        NULL,
  reason           VARCHAR(1000) NOT NULL,
  resolved_by      BIGINT        NOT NULL,
  resolved_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_expert_resolution PRIMARY KEY (resolution_id),
  CONSTRAINT uq_er_line UNIQUE (line_id),
  CONSTRAINT uq_er_appeal UNIQUE (appeal_id),
  CONSTRAINT fk_er_line FOREIGN KEY (line_id) REFERENCES grading_line (line_id),
  CONSTRAINT fk_er_appeal FOREIGN KEY (appeal_id) REFERENCES appeal (appeal_id),
  CONSTRAINT fk_er_clause FOREIGN KEY (basis_clause_id) REFERENCES sop_clause (clause_id),
  CONSTRAINT fk_er_user FOREIGN KEY (resolved_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_er_target CHECK ((line_id IS NULL) <> (appeal_id IS NULL)),
  CONSTRAINT chk_er_decision CHECK (decision IN ('keep','change','score')),
  CONSTRAINT chk_er_line_decision CHECK (line_id IS NULL OR decision = 'score'),
  CONSTRAINT chk_er_appeal_decision CHECK (appeal_id IS NULL OR decision IN ('keep','change')),
  CONSTRAINT chk_er_score CHECK (
    (decision = 'keep' AND score IS NULL AND basis_clause_id IS NULL) OR
    (decision IN ('change','score') AND score IS NOT NULL AND score >= 0 AND basis_clause_id IS NOT NULL)),
  CONSTRAINT chk_er_reason CHECK (CHAR_LENGTH(TRIM(reason)) > 0)
);

-- M11 수료 기준: 추가만 가능 (FR-072, FR-076)
CREATE TABLE IF NOT EXISTS completion_criteria (
  criteria_id         BIGINT       NOT NULL AUTO_INCREMENT,
  objective_rate_pct  INTEGER      NOT NULL,
  decided_by          VARCHAR(100) NOT NULL,
  decided_at          DATE         NOT NULL,
  source_note         VARCHAR(500) NOT NULL,
  effective_from      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_completion_criteria PRIMARY KEY (criteria_id),
  CONSTRAINT chk_cc_rate CHECK (objective_rate_pct BETWEEN 1 AND 100),
  CONSTRAINT chk_cc_source CHECK (CHAR_LENGTH(TRIM(source_note)) > 0)
);

-- M14 AI 전송 기록: 대상은 턴 또는 채점 행 중 하나, 수정·삭제 없음 (FR-084, SC-013)
CREATE TABLE IF NOT EXISTS llm_transmission (
  transmission_id  BIGINT        NOT NULL AUTO_INCREMENT,
  provider_key     VARCHAR(50)   NOT NULL,
  purpose          VARCHAR(10)   NOT NULL,
  turn_id          BIGINT        NULL,
  line_id          BIGINT        NULL,
  payload          TEXT          NOT NULL,          -- 실제 전송 내용(변환 값·조문·제출·질문만)
  sent_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result           VARCHAR(10)   NOT NULL,
  CONSTRAINT pk_llm_transmission PRIMARY KEY (transmission_id),
  CONSTRAINT fk_lt_turn FOREIGN KEY (turn_id) REFERENCES feedback_turn (turn_id),
  CONSTRAINT fk_lt_line FOREIGN KEY (line_id) REFERENCES grading_line (line_id),
  CONSTRAINT chk_lt_target CHECK ((turn_id IS NULL) <> (line_id IS NULL)),
  CONSTRAINT chk_lt_purpose CHECK (purpose IN ('feedback','narrative')),
  CONSTRAINT chk_lt_result CHECK (result IN ('ok','timeout','error'))
);
