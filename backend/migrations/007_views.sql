-- T013: 뷰 변경과 신설 (data-model.md '뷰 변경')

-- 006 에서 criteria_ref 를 지웠으므로 j.* 를 쓰던 기준선 뷰를 명시 열로 다시 만든다 (criteria_id 포함)
CREATE OR REPLACE VIEW v_latest_judgment AS
SELECT x.judgment_id, x.assignment_id, x.result, x.judged_at, x.criteria_id
FROM (SELECT j.judgment_id, j.assignment_id, j.result, j.judged_at, j.criteria_id,
             ROW_NUMBER() OVER (PARTITION BY j.assignment_id ORDER BY j.judged_at DESC, j.judgment_id DESC) AS rn
      FROM completion_judgment j) x
WHERE x.rn = 1;

-- 채점 행 + 전문가 확정 = 표시·집계용 점수 (FR-064). 확정은 선착순 단일 행이다.
--  보류 행: 확정(score) 행이 있으면 그 점수. 이의: 변경(change) 확정이면 이의 단계 행의 점수를 바꾼다.
CREATE OR REPLACE VIEW v_effective_line AS
SELECT l.line_id, l.grading_id, l.step_id, st.step_type, st.rubric_max_score,
       l.line_status AS original_status, l.evaluator, l.score AS original_score,
       l.deduction_reason AS original_reason, l.basis_clause_id AS original_clause_id,
       CASE WHEN ra.resolution_id IS NOT NULL AND ra.decision = 'change' THEN ra.score
            WHEN rl.resolution_id IS NOT NULL THEN rl.score
            ELSE l.score END AS score,
       CASE WHEN ra.resolution_id IS NOT NULL AND ra.decision = 'change' THEN ra.basis_clause_id
            WHEN rl.resolution_id IS NOT NULL THEN rl.basis_clause_id
            ELSE l.basis_clause_id END AS basis_clause_id,
       CASE WHEN ra.resolution_id IS NOT NULL AND ra.decision = 'change' THEN ra.reason
            WHEN rl.resolution_id IS NOT NULL THEN rl.reason
            ELSE l.deduction_reason END AS deduction_reason,
       CASE WHEN l.line_status = 'withheld' AND rl.resolution_id IS NULL THEN 'withheld' ELSE 'scored' END AS line_status,
       CASE WHEN rl.resolution_id IS NOT NULL OR (ra.resolution_id IS NOT NULL AND ra.decision = 'change') THEN 1 ELSE 0 END AS expert_confirmed,
       COALESCE(ra.resolution_id, rl.resolution_id) AS resolution_id
FROM grading_line l
JOIN scenario_step st ON st.step_id = l.step_id
LEFT JOIN expert_resolution rl ON rl.line_id = l.line_id
LEFT JOIN appeal ap ON ap.grading_id = l.grading_id AND ap.step_id = l.step_id
LEFT JOIN expert_resolution ra ON ra.appeal_id = ap.appeal_id;

-- 채점 상태 단일 지점: 미처리 이의와 미확정 보류만 반영 (Q3). 우선순위 FR-059
CREATE OR REPLACE VIEW v_grading_status AS
SELECT b.grading_id, b.run_id, b.mission_id, b.confirmed_at,
       CASE
         WHEN b.rubric_complete = 0 THEN 'ungraded_g6'
         WHEN b.line_cnt = 0 THEN 'grading'
         WHEN b.withheld_cnt > 0 THEN 'narrative_withheld_g7'
         ELSE 'normal'
       END AS grading_status,
       b.appeal_open AS appeal_pending,
       CASE
         WHEN b.appeal_open = 1 THEN 'appeal_pending'
         WHEN b.rubric_complete = 0 THEN 'ungraded_g6'
         WHEN b.line_cnt = 0 THEN 'grading'
         WHEN b.withheld_cnt > 0 THEN 'narrative_withheld_g7'
         ELSE 'normal'
       END AS display_status,
       b.expert_confirmed
FROM (
  SELECT g.grading_id, g.run_id, g.mission_id, g.confirmed_at, mr.rubric_complete,
         (SELECT COUNT(*) FROM grading_line l WHERE l.grading_id = g.grading_id) AS line_cnt,
         (SELECT COUNT(*) FROM v_effective_line e WHERE e.grading_id = g.grading_id AND e.line_status = 'withheld') AS withheld_cnt,
         CASE WHEN EXISTS (SELECT 1 FROM appeal a WHERE a.grading_id = g.grading_id
                           AND NOT EXISTS (SELECT 1 FROM expert_resolution r WHERE r.appeal_id = a.appeal_id)) THEN 1 ELSE 0 END AS appeal_open,
         CASE WHEN EXISTS (SELECT 1 FROM v_effective_line e WHERE e.grading_id = g.grading_id AND e.expert_confirmed = 1)
                OR EXISTS (SELECT 1 FROM appeal a JOIN expert_resolution r ON r.appeal_id = a.appeal_id WHERE a.grading_id = g.grading_id)
              THEN 1 ELSE 0 END AS expert_confirmed
  FROM mission_grading g
  JOIN v_mission_rubric mr ON mr.mission_id = g.mission_id
) b;

-- 실습 단위 표시 상태 하나(상호 배타). 미션 중 가장 우선하는 상태 (F5)
CREATE OR REPLACE VIEW v_run_display AS
SELECT r.run_id, r.trainee_id, r.scenario_id, r.version_id, r.assignment_id, r.ended_at, r.end_kind,
       CASE COALESCE(MIN(CASE gs.display_status WHEN 'appeal_pending' THEN 1 WHEN 'ungraded_g6' THEN 2
                         WHEN 'grading' THEN 3 WHEN 'narrative_withheld_g7' THEN 4 ELSE 5 END), 3)
         WHEN 1 THEN 'appeal_pending' WHEN 2 THEN 'ungraded_g6' WHEN 3 THEN 'grading'
         WHEN 4 THEN 'narrative_withheld_g7' ELSE 'normal' END AS display_status
FROM practice_run r
LEFT JOIN v_grading_status gs ON gs.run_id = r.run_id
GROUP BY r.run_id, r.trainee_id, r.scenario_id, r.version_id, r.assignment_id, r.ended_at, r.end_kind;

-- 판정 대상 실습: 배정·시나리오별 최신 종료 실습(중단 제외). 판과 무관하게 시나리오 단위 (FR-072, F1, F2)
CREATE OR REPLACE VIEW v_judgment_target_run AS
SELECT x.assignment_id, x.scenario_id, x.run_id, x.version_id, x.ended_at
FROM (
  SELECT sa.assignment_id, r.scenario_id, r.run_id, r.version_id, r.ended_at,
         ROW_NUMBER() OVER (PARTITION BY sa.assignment_id, r.scenario_id ORDER BY r.ended_at DESC, r.run_id DESC) AS rn
  FROM session_assignment sa
  JOIN training_session ts ON ts.training_session_id = sa.training_session_id
  JOIN curriculum_item ci ON ci.curriculum_id = ts.curriculum_id
  JOIN scenario_version cv ON cv.version_id = ci.version_id
  JOIN practice_run r ON r.trainee_id = sa.trainee_id AND r.scenario_id = cv.scenario_id
  WHERE r.ended_at IS NOT NULL AND r.end_kind <> 'aborted'
) x
WHERE x.rn = 1;

-- 객관 항목(분기·입력 폼) 득점률. 서술 제외 (FR-076)
CREATE OR REPLACE VIEW v_objective_rate AS
SELECT t.assignment_id, t.scenario_id, t.run_id,
       SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.score END) AS obtained,
       SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END) AS possible,
       CASE WHEN SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END) > 0
            THEN ROUND(100 * SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.score END)
                       / SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END), 2) END AS rate_pct
FROM v_judgment_target_run t
LEFT JOIN mission_grading g ON g.run_id = t.run_id
LEFT JOIN v_effective_line e ON e.grading_id = g.grading_id
GROUP BY t.assignment_id, t.scenario_id, t.run_id;

-- 발급 상태 (M12, SD_04 §9-4)
CREATE OR REPLACE VIEW v_assignment_issue AS
SELECT sa.assignment_id, lj.judgment_id, lj.result AS judgment_result,
       CASE
         WHEN lj.judgment_id IS NULL THEN 'not_judged'
         WHEN lj.result = 'unmet' THEN 'unmet_g8'
         WHEN EXISTS (SELECT 1 FROM certificate_issue c WHERE c.judgment_id = lj.judgment_id AND c.result = 'issued') THEN 'issued'
         WHEN EXISTS (SELECT 1 FROM completion_judgment j JOIN certificate_issue c ON c.judgment_id = j.judgment_id
                      WHERE j.assignment_id = sa.assignment_id AND c.result = 'issued') THEN 'issued'
         WHEN EXISTS (SELECT 1 FROM certificate_issue c WHERE c.judgment_id = lj.judgment_id) THEN 'failed_g9'
         ELSE 'met_not_issued'
       END AS issue_status
FROM session_assignment sa
LEFT JOIN v_latest_judgment lj ON lj.assignment_id = sa.assignment_id;

-- KPI: 판정 대상 실습 기준, 시나리오 단위 이수, 상태 상호 배타 (F1, F2, F5)
CREATE OR REPLACE VIEW v_assignment_kpi AS
SELECT sa.assignment_id, sa.trainee_id, ts.curriculum_id, sa.training_session_id,
       (SELECT COUNT(*) FROM v_judgment_target_run t WHERE t.assignment_id = sa.assignment_id) AS done_scenarios,
       (SELECT COUNT(*) FROM curriculum_item ci WHERE ci.curriculum_id = ts.curriculum_id)     AS total_scenarios,
       (SELECT COUNT(*) FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id = t.run_id
         WHERE t.assignment_id = sa.assignment_id AND d.display_status = 'normal')              AS cnt_normal,
       (SELECT COUNT(*) FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id = t.run_id
         WHERE t.assignment_id = sa.assignment_id AND d.display_status = 'ungraded_g6')         AS cnt_ungraded,
       (SELECT COUNT(*) FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id = t.run_id
         WHERE t.assignment_id = sa.assignment_id AND d.display_status = 'narrative_withheld_g7') AS cnt_withheld,
       (SELECT COUNT(*) FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id = t.run_id
         WHERE t.assignment_id = sa.assignment_id AND d.display_status = 'appeal_pending')      AS cnt_appeal,
       (SELECT COUNT(*) FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id = t.run_id
         WHERE t.assignment_id = sa.assignment_id AND d.display_status = 'grading')             AS cnt_grading,
       COALESCE(i.judgment_result, 'not_judged') AS judgment_status,
       i.issue_status
FROM session_assignment sa
JOIN training_session ts ON ts.training_session_id = sa.training_session_id
JOIN v_assignment_issue i ON i.assignment_id = sa.assignment_id;

-- 전문가 큐: 미확정 보류와 미처리 이의, 직무와 발생 시각 (FR-057). 지연은 서비스에서 계산
CREATE OR REPLACE VIEW v_expert_queue AS
SELECT 'withheld' AS item_kind, l.line_id AS item_id, l.line_id, NULL AS appeal_id, g.grading_id, l.step_id,
       r.run_id, r.trainee_id, NULL AS filed_by, s.job_family, g.submitted_at AS occurred_at
FROM grading_line l
JOIN mission_grading g ON g.grading_id = l.grading_id
JOIN practice_run r ON r.run_id = g.run_id
JOIN scenario s ON s.scenario_id = r.scenario_id
WHERE l.line_status = 'withheld' AND NOT EXISTS (SELECT 1 FROM expert_resolution e WHERE e.line_id = l.line_id)
UNION ALL
SELECT 'appeal', a.appeal_id, NULL, a.appeal_id, g.grading_id, a.step_id,
       r.run_id, r.trainee_id, a.filed_by, s.job_family, a.filed_at
FROM appeal a
JOIN mission_grading g ON g.grading_id = a.grading_id
JOIN practice_run r ON r.run_id = g.run_id
JOIN scenario s ON s.scenario_id = r.scenario_id
WHERE NOT EXISTS (SELECT 1 FROM expert_resolution e WHERE e.appeal_id = a.appeal_id);

-- 현재 게시 판이 아닌 판을 담은 과정 (FR-032)
CREATE OR REPLACE VIEW v_assignment_stale AS
SELECT ci.curriculum_id, ci.version_id, v.scenario_id, v.version_no, cv.version_id AS current_version_id, cv.version_no AS current_version_no
FROM curriculum_item ci
JOIN scenario_version v ON v.version_id = ci.version_id
LEFT JOIN v_current_version cv ON cv.scenario_id = v.scenario_id
WHERE cv.version_id IS NULL OR cv.version_id <> ci.version_id;

-- 게이트 판정 단일 지점: G4 최신 시도, G5 최신 응답 턴, G7 미확정 보류만 (F3, Q3)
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
SELECT 'G4', 'step_attempt', x.attempt_id
  FROM (SELECT a.attempt_id, ROW_NUMBER() OVER (PARTITION BY a.run_id, a.step_id ORDER BY a.attempt_id DESC) AS rn
        FROM step_attempt a) x
  WHERE x.rn = 1 AND EXISTS (SELECT 1 FROM validation_error e WHERE e.attempt_id = x.attempt_id)
UNION ALL
SELECT 'G5', 'feedback_turn', x.turn_id
  FROM (SELECT f.turn_id, f.outcome, ROW_NUMBER() OVER (PARTITION BY f.attempt_id ORDER BY f.turn_no DESC) AS rn
        FROM v_feedback_display f WHERE f.outcome <> 'waiting') x
  WHERE x.rn = 1 AND x.outcome = 'mismatch'
UNION ALL
SELECT 'G6', 'mission_grading', g.grading_id FROM v_grading_status g WHERE g.grading_status = 'ungraded_g6'
UNION ALL
SELECT 'G7', 'grading_line', e.line_id FROM v_effective_line e WHERE e.line_status = 'withheld'
UNION ALL
SELECT 'G8', 'completion_judgment', j.judgment_id FROM v_latest_judgment j WHERE j.result = 'unmet'
UNION ALL
SELECT 'G9', 'certificate_issue', x.issue_id
  FROM (SELECT c.issue_id, c.judgment_id, c.result,
               ROW_NUMBER() OVER (PARTITION BY c.judgment_id ORDER BY c.attempted_at DESC, c.issue_id DESC) AS rn
        FROM certificate_issue c) x
  WHERE x.rn = 1 AND x.result = 'failed';
