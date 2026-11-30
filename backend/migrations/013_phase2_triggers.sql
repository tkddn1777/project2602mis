-- 2차 T010: 트리거 추가 (data-model.md 002 §3). 1차 트리거는 그대로 두고 같은 이벤트에 검사 트리거를 더한다.
-- 원칙 I: 전문가 해설·기준 요약은 그 단계의 연결 조문 번호를 포함해야 한다 (P2-R3). 원칙 II·FR-024: 게시 판 불변.
DELIMITER //

-- ── 기준 요약 (scenario_step.criterion_summary) ─────────────────
DROP TRIGGER IF EXISTS trg_step_p2_bi //
CREATE TRIGGER trg_step_p2_bi BEFORE INSERT ON scenario_step FOR EACH ROW
BEGIN
  -- 단계 삽입 시점에는 조문 연결이 아직 없으므로 기준 요약은 연결 뒤 UPDATE 로만 넣는다
  IF NEW.criterion_summary IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: criterion summary must be set after clause links';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_step_p2_bu //
CREATE TRIGGER trg_step_p2_bu BEFORE UPDATE ON scenario_step FOR EACH ROW
BEGIN
  IF NEW.criterion_summary IS NOT NULL AND NOT (NEW.criterion_summary <=> OLD.criterion_summary)
     AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                     WHERE l.step_id = NEW.step_id AND INSTR(NEW.criterion_summary, c.clause_code) > 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: explanation must cite a linked clause';
  END IF;
END //

-- ── 선택지 해설 (step_choice.explanation_text) ─────────────────
DROP TRIGGER IF EXISTS trg_choice_p2_bi //
CREATE TRIGGER trg_choice_p2_bi BEFORE INSERT ON step_choice FOR EACH ROW
BEGIN
  IF NEW.explanation_text IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                     WHERE l.step_id = NEW.step_id AND INSTR(NEW.explanation_text, c.clause_code) > 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: explanation must cite a linked clause';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_choice_p2_bu //
CREATE TRIGGER trg_choice_p2_bu BEFORE UPDATE ON step_choice FOR EACH ROW
BEGIN
  IF NEW.explanation_text IS NOT NULL AND NOT (NEW.explanation_text <=> OLD.explanation_text)
     AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                     WHERE l.step_id = NEW.step_id AND INSTR(NEW.explanation_text, c.clause_code) > 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: explanation must cite a linked clause';
  END IF;
END //

-- ── 입력 칸 해설 (step_field_explanation) ──────────────────────
DROP TRIGGER IF EXISTS trg_sfe_bi //
CREATE TRIGGER trg_sfe_bi BEFORE INSERT ON step_field_explanation FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = NEW.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: explanation of published version is immutable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
                 JOIN clone_field f ON f.version_id = m.version_id AND f.screen_key = s.clone_screen_key
                 WHERE s.step_id = NEW.step_id AND f.field_key = NEW.field_key) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: field explanation must refer to a field of the step clone screen';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                 WHERE l.step_id = NEW.step_id AND INSTR(NEW.explanation_text, c.clause_code) > 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: explanation must cite a linked clause';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_sfe_bu //
CREATE TRIGGER trg_sfe_bu BEFORE UPDATE ON step_field_explanation FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: field explanation is replaced by delete and insert on drafts';
END //
DROP TRIGGER IF EXISTS trg_sfe_bd //
CREATE TRIGGER trg_sfe_bd BEFORE DELETE ON step_field_explanation FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: explanation of published version is immutable';
  END IF;
END //

-- ── 재표시 항목 (step_recall_field) ───────────────────────────
DROP TRIGGER IF EXISTS trg_srf_bi //
CREATE TRIGGER trg_srf_bi BEFORE INSERT ON step_recall_field FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = NEW.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: recall field of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_srf_bu //
CREATE TRIGGER trg_srf_bu BEFORE UPDATE ON step_recall_field FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: recall field of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_srf_bd //
CREATE TRIGGER trg_srf_bd BEFORE DELETE ON step_recall_field FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: recall field of published version is immutable';
  END IF;
END //

-- ── 평가 기준 항목 (rubric_criterion): 서술 단계만, 게시 판 불변 ───
DROP TRIGGER IF EXISTS trg_rc_bi //
CREATE TRIGGER trg_rc_bi BEFORE INSERT ON rubric_criterion FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = NEW.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: rubric criterion of published version is immutable';
  END IF;
  IF (SELECT step_type FROM scenario_step WHERE step_id = NEW.step_id) <> 'narrative' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: rubric criteria items are for narrative steps only';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_rc_bu //
CREATE TRIGGER trg_rc_bu BEFORE UPDATE ON rubric_criterion FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: rubric criterion of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_rc_bd //
CREATE TRIGGER trg_rc_bd BEFORE DELETE ON rubric_criterion FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: rubric criterion of published version is immutable';
  END IF;
END //

-- ── 빠진 기준 항목 기록: 같은 단계 항목만, 추가 전용 ─────────────
DROP TRIGGER IF EXISTS trg_gmc_bi //
CREATE TRIGGER trg_gmc_bi BEFORE INSERT ON grading_missing_criterion FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM grading_line l JOIN rubric_criterion c ON c.step_id = l.step_id
                 WHERE l.line_id = NEW.line_id AND c.criterion_id = NEW.criterion_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: missing criterion must belong to the grading line step';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_gmc_bu //
CREATE TRIGGER trg_gmc_bu BEFORE UPDATE ON grading_missing_criterion FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: grading record is append-only';
END //
DROP TRIGGER IF EXISTS trg_gmc_bd //
CREATE TRIGGER trg_gmc_bd BEFORE DELETE ON grading_missing_criterion FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: grading record is append-only';
END //
DROP TRIGGER IF EXISTS trg_rmc_bi //
CREATE TRIGGER trg_rmc_bi BEFORE INSERT ON resolution_missing_criterion FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM expert_resolution r JOIN grading_line l ON l.line_id = r.line_id
                 JOIN rubric_criterion c ON c.step_id = l.step_id
                 WHERE r.resolution_id = NEW.resolution_id AND c.criterion_id = NEW.criterion_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: missing criterion must belong to the resolved line step';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_rmc_bu //
CREATE TRIGGER trg_rmc_bu BEFORE UPDATE ON resolution_missing_criterion FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: resolution record is append-only';
END //
DROP TRIGGER IF EXISTS trg_rmc_bd //
CREATE TRIGGER trg_rmc_bd BEFORE DELETE ON resolution_missing_criterion FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: resolution record is append-only';
END //

-- ── 게시 시점 재검사: 해설·기준 요약의 조문 번호가 여전히 연결 조문인가 (EXPL_UNLINKED) ──
DROP TRIGGER IF EXISTS trg_version_p2_bu //
CREATE TRIGGER trg_version_p2_bu BEFORE UPDATE ON scenario_version FOR EACH ROW
BEGIN
  IF OLD.status = 'draft' AND NEW.status = 'published' THEN
    IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
               WHERE m.version_id = NEW.version_id AND s.criterion_summary IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                                 WHERE l.step_id = s.step_id AND INSTR(s.criterion_summary, c.clause_code) > 0))
       OR EXISTS (SELECT 1 FROM step_choice ch JOIN scenario_step s ON s.step_id = ch.step_id JOIN scenario_mission m ON m.mission_id = s.mission_id
               WHERE m.version_id = NEW.version_id AND ch.explanation_text IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                                 WHERE l.step_id = s.step_id AND INSTR(ch.explanation_text, c.clause_code) > 0))
       OR EXISTS (SELECT 1 FROM step_field_explanation fe JOIN scenario_step s ON s.step_id = fe.step_id JOIN scenario_mission m ON m.mission_id = s.mission_id
               WHERE m.version_id = NEW.version_id
                 AND NOT EXISTS (SELECT 1 FROM step_clause_link l JOIN sop_clause c ON c.clause_id = l.clause_id
                                 WHERE l.step_id = s.step_id AND INSTR(fe.explanation_text, c.clause_code) > 0)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P1: explanation cites a clause that is no longer linked (EXPL_UNLINKED)';
    END IF;
  END IF;
END //

-- ── 시험 모드 고정: 실습 시작 뒤 바꾸지 않는다 ──────────────────
DROP TRIGGER IF EXISTS trg_run_p2_bu //
CREATE TRIGGER trg_run_p2_bu BEFORE UPDATE ON practice_run FOR EACH ROW
BEGIN
  IF NEW.test_mode <> OLD.test_mode THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'P2: run test mode is fixed at start';
  END IF;
END //

DELIMITER ;
