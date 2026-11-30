-- 2차 T007: 기존 테이블에 컬럼 추가만 한다 (data-model.md 002 §1·§3). NULL/기본값 = 1차 동작. 기존 행 UPDATE 없음.

-- 미션 대상 레코드 (FR-251·253)
ALTER TABLE scenario_mission ADD COLUMN IF NOT EXISTS target_record_no INTEGER NULL;
ALTER TABLE scenario_mission DROP CONSTRAINT IF EXISTS chk_mission_target;
ALTER TABLE scenario_mission ADD CONSTRAINT chk_mission_target CHECK (target_record_no IS NULL OR target_record_no >= 1);

-- 전문가 기준 요약·선택지 해설 (FR-223·227)
ALTER TABLE scenario_step ADD COLUMN IF NOT EXISTS criterion_summary VARCHAR(1000) NULL;
ALTER TABLE step_choice ADD COLUMN IF NOT EXISTS explanation_text VARCHAR(1000) NULL;

-- 시험 모드 실습 (FR-213·214). 기존 실습은 모두 신입사원 실습이므로 FALSE
ALTER TABLE practice_run ADD COLUMN IF NOT EXISTS test_mode BOOLEAN NOT NULL DEFAULT FALSE;

-- 입력 폼에서 고른 레코드 (FR-254)
ALTER TABLE step_attempt ADD COLUMN IF NOT EXISTS record_no INTEGER NULL;

-- 세 줄 피드백·출처·질문 답변·시험 모드 (FR-221~235). 2차 이전 턴은 NULL(1차 방식 표시)
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS my_answer_text TEXT NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS criterion_text TEXT NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS criterion_source VARCHAR(6) NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS gap_text TEXT NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS gap_source VARCHAR(6) NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS answer_text TEXT NULL;
ALTER TABLE feedback_turn ADD COLUMN IF NOT EXISTS test_llm_mode VARCHAR(10) NULL;
ALTER TABLE feedback_turn DROP CONSTRAINT IF EXISTS chk_turn_criterion_src;
ALTER TABLE feedback_turn ADD CONSTRAINT chk_turn_criterion_src CHECK ((criterion_text IS NULL AND criterion_source IS NULL) OR (criterion_text IS NOT NULL AND criterion_source IN ('expert','ai')));
ALTER TABLE feedback_turn DROP CONSTRAINT IF EXISTS chk_turn_gap_src;
ALTER TABLE feedback_turn ADD CONSTRAINT chk_turn_gap_src CHECK ((gap_text IS NULL AND gap_source IS NULL) OR (gap_text IS NOT NULL AND gap_source IN ('expert','ai')));
ALTER TABLE feedback_turn DROP CONSTRAINT IF EXISTS chk_turn_test_mode;
ALTER TABLE feedback_turn ADD CONSTRAINT chk_turn_test_mode CHECK (test_llm_mode IS NULL OR test_llm_mode IN ('match','mismatch','delay','fail'));
