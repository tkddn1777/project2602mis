-- 2차 T008: 새 테이블 5개 (data-model.md 002 §3). 모두 빈 테이블로 시작한다.

CREATE TABLE IF NOT EXISTS step_field_explanation (
  step_id          BIGINT        NOT NULL,
  field_key        VARCHAR(100)  NOT NULL,
  explanation_text VARCHAR(1000) NOT NULL,
  CONSTRAINT pk_step_field_expl PRIMARY KEY (step_id, field_key),
  CONSTRAINT fk_sfe_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT chk_sfe_text CHECK (CHAR_LENGTH(TRIM(explanation_text)) > 0)
);

CREATE TABLE IF NOT EXISTS step_recall_field (
  step_id             BIGINT        NOT NULL,
  sort_no             INTEGER       NOT NULL,
  dataset_field_name  VARCHAR(100)  NOT NULL,
  label               VARCHAR(100)  NOT NULL,
  CONSTRAINT pk_step_recall PRIMARY KEY (step_id, sort_no),
  CONSTRAINT uq_step_recall UNIQUE (step_id, dataset_field_name),
  CONSTRAINT fk_srf_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id),
  CONSTRAINT chk_srf_sort CHECK (sort_no >= 1),
  CONSTRAINT chk_srf_label CHECK (CHAR_LENGTH(TRIM(label)) > 0)
);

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
