-- T014: 트리거 변경과 신설 (data-model.md '트리거 변경'). 원칙 II: 서비스 점검 뒤 DB 가 한 번 더 막는다.
DELIMITER //

-- G2 · F6 · BR-OB-09: 게시 판은 어떤 갱신도 거부. 게시 전환 시 끊긴 분기·종단 없음(되돌아가는 분기) 거부
DROP TRIGGER IF EXISTS trg_version_bu //
CREATE TRIGGER trg_version_bu BEFORE UPDATE ON scenario_version FOR EACH ROW
BEGIN
  IF OLD.status = 'published' THEN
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
    IF EXISTS (SELECT 1 FROM step_choice c JOIN scenario_step s ON s.step_id = c.step_id
               JOIN scenario_mission m ON m.mission_id = s.mission_id
               WHERE m.version_id = NEW.version_id AND c.next_step_id IS NULL AND c.is_terminal = FALSE) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'F6: dangling branch (choice without next step or terminal)';
    END IF;
    IF EXISTS (SELECT 1 FROM step_choice c JOIN scenario_step s ON s.step_id = c.step_id
               JOIN scenario_mission m ON m.mission_id = s.mission_id
               LEFT JOIN scenario_step n ON n.step_id = c.next_step_id
               LEFT JOIN scenario_mission nm ON nm.mission_id = n.mission_id
               WHERE m.version_id = NEW.version_id AND c.next_step_id IS NOT NULL
                 AND (nm.version_id <> m.version_id OR n.mission_id <> s.mission_id OR n.step_no <= s.step_no)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'F6: branch without terminal path (backward or cross-mission edge)';
    END IF;
  END IF;
END //

-- 게시 판 불변 확대: 미션·단계 삽입, 선택지·예외 케이스·업무 선택 (FR-024)
DROP TRIGGER IF EXISTS trg_mission_bi //
CREATE TRIGGER trg_mission_bi BEFORE INSERT ON scenario_mission FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = NEW.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: mission of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_mission_bu //
CREATE TRIGGER trg_mission_bu BEFORE UPDATE ON scenario_mission FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: mission of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_mission_bd //
CREATE TRIGGER trg_mission_bd BEFORE DELETE ON scenario_mission FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: mission of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_step_bi //
CREATE TRIGGER trg_step_bi BEFORE INSERT ON scenario_step FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_mission m JOIN scenario_version v ON v.version_id = m.version_id
             WHERE m.mission_id = NEW.mission_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: step of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_choice_bi //
CREATE TRIGGER trg_choice_bi BEFORE INSERT ON step_choice FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id
             WHERE s.step_id = NEW.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: choice of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_choice_bu //
CREATE TRIGGER trg_choice_bu BEFORE UPDATE ON step_choice FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id
             WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: choice of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_choice_bd //
CREATE TRIGGER trg_choice_bd BEFORE DELETE ON step_choice FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM scenario_step s JOIN scenario_mission m ON m.mission_id = s.mission_id
             JOIN scenario_version v ON v.version_id = m.version_id
             WHERE s.step_id = OLD.step_id AND v.status = 'published') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: choice of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_case_bi //
CREATE TRIGGER trg_case_bi BEFORE INSERT ON exception_case FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = NEW.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: exception case of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_case_bu //
CREATE TRIGGER trg_case_bu BEFORE UPDATE ON exception_case FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: exception case of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_case_bd //
CREATE TRIGGER trg_case_bd BEFORE DELETE ON exception_case FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: exception case of published version is immutable';
  END IF;
END //

DROP TRIGGER IF EXISTS trg_vtask_bi //
CREATE TRIGGER trg_vtask_bi BEFORE INSERT ON version_task FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = NEW.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: task selection of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_vtask_bd //
CREATE TRIGGER trg_vtask_bd BEFORE DELETE ON version_task FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-09: task selection of published version is immutable';
  END IF;
END //

-- 클론 정의: 게시된 판의 정의는 수정·삭제 거부 (FR-026)
DROP TRIGGER IF EXISTS trg_cscreen_bi //
CREATE TRIGGER trg_cscreen_bi BEFORE INSERT ON clone_screen FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = NEW.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone screen of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_cscreen_bu //
CREATE TRIGGER trg_cscreen_bu BEFORE UPDATE ON clone_screen FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone screen of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_cscreen_bd //
CREATE TRIGGER trg_cscreen_bd BEFORE DELETE ON clone_screen FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone screen of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_cfield_bi //
CREATE TRIGGER trg_cfield_bi BEFORE INSERT ON clone_field FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = NEW.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone field of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_cfield_bu //
CREATE TRIGGER trg_cfield_bu BEFORE UPDATE ON clone_field FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone field of published version is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_cfield_bd //
CREATE TRIGGER trg_cfield_bd BEFORE DELETE ON clone_field FOR EACH ROW
BEGIN
  IF (SELECT status FROM scenario_version WHERE version_id = OLD.version_id) = 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-026: clone field of published version is immutable';
  END IF;
END //

-- H2 · FR-049: 현재 게시 판으로만 시작, scenario_id 를 판에서 채운다(진행 중 1개 UNIQUE 의 입력)
DROP TRIGGER IF EXISTS trg_run_bi //
CREATE TRIGGER trg_run_bi BEFORE INSERT ON practice_run FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM v_current_version c WHERE c.version_id = NEW.version_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H2: practice must start on the current published version';
  END IF;
  SET NEW.scenario_id = (SELECT scenario_id FROM scenario_version WHERE version_id = NEW.version_id);
  IF NEW.ended_at IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-049: a run starts in progress';
  END IF;
END //
-- 판·데이터셋·실습자 고정, 종료된 실습은 다시 열지 않는다
DROP TRIGGER IF EXISTS trg_run_bu //
CREATE TRIGGER trg_run_bu BEFORE UPDATE ON practice_run FOR EACH ROW
BEGIN
  IF NEW.version_id <> OLD.version_id OR NEW.dataset_id <> OLD.dataset_id OR NEW.trainee_id <> OLD.trainee_id
     OR NEW.scenario_id <> OLD.scenario_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H4: run version, dataset and trainee are fixed';
  END IF;
  IF OLD.ended_at IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-049: ended run is immutable';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_run_bd //
CREATE TRIGGER trg_run_bd BEFORE DELETE ON practice_run FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-049: runs are never deleted';
END //

-- 종료된 실습에는 시도를 더하지 않는다 (H4 기존 규칙 + 종료 검사)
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
  IF (SELECT ended_at FROM practice_run WHERE run_id = NEW.run_id) IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-049: run already ended';
  END IF;
END //

-- H3 · FR-031: 현재 게시 판이 아닌 판을 담은 커리큘럼으로 새 배정 거부
DROP TRIGGER IF EXISTS trg_assignment_bi //
CREATE TRIGGER trg_assignment_bi BEFORE INSERT ON session_assignment FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM training_session ts JOIN curriculum_item ci ON ci.curriculum_id = ts.curriculum_id
             WHERE ts.training_session_id = NEW.training_session_id
               AND NOT EXISTS (SELECT 1 FROM v_current_version c WHERE c.version_id = ci.version_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'H3: curriculum contains a non-current version';
  END IF;
END //

-- FR-063 · FR-064: 대상 정합, 배점 이내, 연결 조문만, 실습자·이의 신고자 본인 거부
DROP TRIGGER IF EXISTS trg_resolution_bi //
CREATE TRIGGER trg_resolution_bi BEFORE INSERT ON expert_resolution FOR EACH ROW
BEGIN
  DECLARE v_step BIGINT;
  DECLARE v_trainee BIGINT;
  DECLARE v_filer BIGINT DEFAULT NULL;
  IF NEW.line_id IS NOT NULL THEN
    SELECT l.step_id, r.trainee_id INTO v_step, v_trainee
      FROM grading_line l JOIN mission_grading g ON g.grading_id = l.grading_id JOIN practice_run r ON r.run_id = g.run_id
      WHERE l.line_id = NEW.line_id AND l.line_status = 'withheld';
    IF v_step IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-063: resolution target is not a withheld line';
    END IF;
  ELSE
    SELECT a.step_id, r.trainee_id, a.filed_by INTO v_step, v_trainee, v_filer
      FROM appeal a JOIN mission_grading g ON g.grading_id = a.grading_id JOIN practice_run r ON r.run_id = g.run_id
      WHERE a.appeal_id = NEW.appeal_id;
    IF v_step IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-063: resolution target appeal not found';
    END IF;
    IF NEW.decision = 'change' AND NOT EXISTS (SELECT 1 FROM appeal a JOIN grading_line l ON l.grading_id = a.grading_id AND l.step_id = a.step_id
                                               WHERE a.appeal_id = NEW.appeal_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-066: appealed step has no grading line to change';
    END IF;
  END IF;
  IF NEW.resolved_by = v_trainee OR NEW.resolved_by = v_filer THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-002: trainee or appellant cannot resolve own case';
  END IF;
  IF NEW.score IS NOT NULL AND NEW.score > (SELECT rubric_max_score FROM scenario_step WHERE step_id = v_step) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-06: score exceeds rubric max';
  END IF;
  IF NEW.basis_clause_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM step_clause_link l WHERE l.step_id = v_step AND l.clause_id = NEW.basis_clause_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BR-OB-03: basis clause is not linked to the step';
  END IF;
END //

-- 추가만 가능한 기록들: 수정·삭제 거부
DROP TRIGGER IF EXISTS trg_resolution_bu //
CREATE TRIGGER trg_resolution_bu BEFORE UPDATE ON expert_resolution FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: expert_resolution'; END //
DROP TRIGGER IF EXISTS trg_resolution_bd //
CREATE TRIGGER trg_resolution_bd BEFORE DELETE ON expert_resolution FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: expert_resolution'; END //
DROP TRIGGER IF EXISTS trg_criteria_bu //
CREATE TRIGGER trg_criteria_bu BEFORE UPDATE ON completion_criteria FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: completion_criteria'; END //
DROP TRIGGER IF EXISTS trg_criteria_bd //
CREATE TRIGGER trg_criteria_bd BEFORE DELETE ON completion_criteria FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: completion_criteria'; END //
DROP TRIGGER IF EXISTS trg_ura_bu //
CREATE TRIGGER trg_ura_bu BEFORE UPDATE ON user_role_audit FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: user_role_audit'; END //
DROP TRIGGER IF EXISTS trg_ura_bd //
CREATE TRIGGER trg_ura_bd BEFORE DELETE ON user_role_audit FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: user_role_audit'; END //
DROP TRIGGER IF EXISTS trg_lpr_bu //
CREATE TRIGGER trg_lpr_bu BEFORE UPDATE ON llm_provider_review FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: llm_provider_review'; END //
DROP TRIGGER IF EXISTS trg_lpr_bd //
CREATE TRIGGER trg_lpr_bd BEFORE DELETE ON llm_provider_review FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: llm_provider_review'; END //
DROP TRIGGER IF EXISTS trg_infosec_bu //
CREATE TRIGGER trg_infosec_bu BEFORE UPDATE ON infosec_review FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: infosec_review'; END //
DROP TRIGGER IF EXISTS trg_infosec_bd //
CREATE TRIGGER trg_infosec_bd BEFORE DELETE ON infosec_review FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: infosec_review'; END //
DROP TRIGGER IF EXISTS trg_cj_bu //
CREATE TRIGGER trg_cj_bu BEFORE UPDATE ON completion_judgment FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: completion_judgment'; END //
DROP TRIGGER IF EXISTS trg_cj_bd //
CREATE TRIGGER trg_cj_bd BEFORE DELETE ON completion_judgment FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: completion_judgment'; END //

-- Q1: 신규 판정은 적용 기준 참조 필수
DROP TRIGGER IF EXISTS trg_cj_bi //
CREATE TRIGGER trg_cj_bi BEFORE INSERT ON completion_judgment FOR EACH ROW
BEGIN
  IF NEW.criteria_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Q1: completion judgment must reference criteria';
  END IF;
END //

-- FR-055 · FR-084: 공급원 최신 검토가 pass 일 때만 전송 기록. 수정·삭제 없음
DROP TRIGGER IF EXISTS trg_lt_bi //
CREATE TRIGGER trg_lt_bi BEFORE INSERT ON llm_transmission FOR EACH ROW
BEGIN
  IF COALESCE((SELECT x.result FROM llm_provider_review x WHERE x.provider_key = NEW.provider_key
               ORDER BY x.reviewed_at DESC, x.review_id DESC LIMIT 1), 'none') <> 'pass' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-055: provider has no passing infosec review';
  END IF;
END //
DROP TRIGGER IF EXISTS trg_lt_bu //
CREATE TRIGGER trg_lt_bu BEFORE UPDATE ON llm_transmission FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: llm_transmission'; END //
DROP TRIGGER IF EXISTS trg_lt_bd //
CREATE TRIGGER trg_lt_bd BEFORE DELETE ON llm_transmission FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only: llm_transmission'; END //

-- 이의: 결과 확인 완료 후 신고 불가, 단계는 채점 미션의 단계 (FR-058)
DROP TRIGGER IF EXISTS trg_appeal_bi //
CREATE TRIGGER trg_appeal_bi BEFORE INSERT ON appeal FOR EACH ROW
BEGIN
  IF (SELECT confirmed_at FROM mission_grading WHERE grading_id = NEW.grading_id) IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-058: grading already confirmed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mission_grading g JOIN scenario_step s ON s.mission_id = g.mission_id
                 WHERE g.grading_id = NEW.grading_id AND s.step_id = NEW.step_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FR-058: appealed step does not belong to the graded mission';
  END IF;
END //

DELIMITER ;
