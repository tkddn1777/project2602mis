-- T012: 기존 테이블 변경 (data-model.md '기존 테이블 변경'). user_role·work_request 는 002·003 에서 적용됨.

-- 클론 화면 연결과 상황 설명 (F7, FR-026)
ALTER TABLE scenario_step ADD COLUMN IF NOT EXISTS clone_screen_key VARCHAR(50) NULL;
ALTER TABLE scenario_step ADD COLUMN IF NOT EXISTS situation_text VARCHAR(4000) NULL;

-- 동시 저작 충돌 검출
ALTER TABLE scenario_version ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0;

-- 이의: 단계 지정과 10~500자 사유 필수 (FR-058)
ALTER TABLE appeal ADD COLUMN IF NOT EXISTS step_id BIGINT NULL;
UPDATE appeal a SET a.step_id = (SELECT MAX(l.step_id) FROM grading_line l WHERE l.grading_id = a.grading_id) WHERE a.step_id IS NULL;
ALTER TABLE appeal MODIFY step_id BIGINT NOT NULL;
ALTER TABLE appeal ADD CONSTRAINT fk_appeal_step FOREIGN KEY (step_id) REFERENCES scenario_step (step_id);
UPDATE appeal SET note = RPAD(COALESCE(note, '사유 미기재(이전 자료)'), 10, '.') WHERE note IS NULL OR CHAR_LENGTH(note) < 10;
ALTER TABLE appeal MODIFY note VARCHAR(500) NOT NULL;
ALTER TABLE appeal ADD CONSTRAINT chk_appeal_note CHECK (CHAR_LENGTH(note) BETWEEN 10 AND 500);

-- G7 해제 기록 허용 (Q3: 전문가 확정이 해제 주체)
ALTER TABLE gate_event DROP CONSTRAINT IF EXISTS chk_ge_g7_wall;

-- 수료 판정: criteria_ref → criteria_id (Q1). 신규 판정은 필수(트리거)
ALTER TABLE completion_judgment ADD COLUMN IF NOT EXISTS criteria_id BIGINT NULL;
UPDATE completion_judgment SET criteria_id = (SELECT MIN(criteria_id) FROM completion_criteria) WHERE criteria_id IS NULL;
ALTER TABLE completion_judgment ADD CONSTRAINT fk_cj_criteria FOREIGN KEY (criteria_id) REFERENCES completion_criteria (criteria_id);
ALTER TABLE completion_judgment DROP COLUMN IF EXISTS criteria_ref;

-- 보안성 검토: 근거 문서 번호 필수 (A5)
ALTER TABLE infosec_review ADD COLUMN IF NOT EXISTS doc_no VARCHAR(100) NULL;
UPDATE infosec_review SET doc_no = 'SEED-DOC-000' WHERE doc_no IS NULL;
ALTER TABLE infosec_review MODIFY doc_no VARCHAR(100) NOT NULL;
ALTER TABLE infosec_review ADD CONSTRAINT chk_infosec_doc CHECK (CHAR_LENGTH(TRIM(doc_no)) > 0);

-- 실습: 중단(aborted) 추가와 시나리오당 진행 중 1개 (FR-049)
ALTER TABLE practice_run DROP CONSTRAINT IF EXISTS chk_run_end;
ALTER TABLE practice_run ADD CONSTRAINT chk_run_end CHECK (
  (ended_at IS NULL AND end_kind IS NULL) OR
  (ended_at IS NOT NULL AND end_kind IN ('finish','retry','aborted')));
ALTER TABLE practice_run ADD COLUMN IF NOT EXISTS scenario_id BIGINT NULL;
UPDATE practice_run r SET r.scenario_id = (SELECT v.scenario_id FROM scenario_version v WHERE v.version_id = r.version_id) WHERE r.scenario_id IS NULL;
ALTER TABLE practice_run MODIFY scenario_id BIGINT NOT NULL;
ALTER TABLE practice_run ADD CONSTRAINT fk_run_scenario FOREIGN KEY (scenario_id) REFERENCES scenario (scenario_id);
ALTER TABLE practice_run ADD COLUMN IF NOT EXISTS active_key VARCHAR(50)
  GENERATED ALWAYS AS (CASE WHEN ended_at IS NULL THEN CONCAT(trainee_id, '-', scenario_id) END) STORED;
ALTER TABLE practice_run ADD CONSTRAINT uq_run_active UNIQUE (active_key);
