-- 2차 T009: 뷰 신설·재생성 (data-model.md 002 §3.8). 데이터는 바뀌지 않는다.

-- 피드백 표시 단일 지점. 1차 컬럼(guide_text_shown, next_action_shown)은 그대로 두고 2차 표시 규칙을 더한다.
--  · is_correct_shown: 제출 분석 턴에서만 (추가 질문·재분석은 판정 없음, FR-231)
--  · AI 출처 줄과 질문 답변은 인용 검증 통과(matched)일 때만, 전문가 출처 줄은 저장 시 검증되어 늘 (FR-224, P2-R3)
CREATE OR REPLACE VIEW v_feedback_display AS
SELECT b.turn_id, b.attempt_id, b.turn_no, b.turn_kind, b.outcome,
       CASE WHEN b.outcome = 'matched' THEN b.guide_text END       AS guide_text_shown,
       CASE WHEN b.outcome = 'matched' THEN b.next_action_text END AS next_action_shown,
       CASE WHEN b.outcome = 'matched' AND b.turn_kind = 'submission' THEN b.is_correct END AS is_correct_shown,
       b.my_answer_text AS my_answer_shown,
       CASE WHEN b.criterion_source = 'expert' OR (b.criterion_source = 'ai' AND b.outcome = 'matched') THEN b.criterion_text END AS criterion_shown,
       CASE WHEN b.criterion_source = 'expert' OR (b.criterion_source = 'ai' AND b.outcome = 'matched') THEN b.criterion_source END AS criterion_source_shown,
       CASE WHEN b.gap_source = 'expert' OR (b.gap_source = 'ai' AND b.outcome = 'matched') THEN b.gap_text END AS gap_shown,
       CASE WHEN b.gap_source = 'expert' OR (b.gap_source = 'ai' AND b.outcome = 'matched') THEN b.gap_source END AS gap_source_shown,
       CASE WHEN b.outcome = 'matched' THEN b.answer_text END AS answer_shown,
       b.test_llm_mode,
       (b.my_answer_text IS NULL AND b.criterion_text IS NULL AND b.gap_text IS NULL AND b.answer_text IS NULL) AS legacy
FROM (
  SELECT t.turn_id, t.attempt_id, t.turn_no, t.turn_kind, t.guide_text, t.next_action_text, t.is_correct,
         t.my_answer_text, t.criterion_text, t.criterion_source, t.gap_text, t.gap_source, t.answer_text, t.test_llm_mode,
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

-- 판정 대상 실습: 시험 모드 실습 제외 (FR-214). 기존 행은 모두 test_mode=FALSE 라 결과 불변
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
  WHERE r.ended_at IS NOT NULL AND r.end_kind <> 'aborted' AND r.test_mode = FALSE
) x
WHERE x.rn = 1;

-- 전문가 큐: 시험 모드 실습 제외 (FR-214)
CREATE OR REPLACE VIEW v_expert_queue AS
SELECT 'withheld' AS item_kind, l.line_id AS item_id, l.line_id, NULL AS appeal_id, g.grading_id, l.step_id,
       r.run_id, r.trainee_id, NULL AS filed_by, s.job_family, g.submitted_at AS occurred_at
FROM grading_line l
JOIN mission_grading g ON g.grading_id = l.grading_id
JOIN practice_run r ON r.run_id = g.run_id
JOIN scenario s ON s.scenario_id = r.scenario_id
WHERE l.line_status = 'withheld' AND r.test_mode = FALSE AND NOT EXISTS (SELECT 1 FROM expert_resolution e WHERE e.line_id = l.line_id)
UNION ALL
SELECT 'appeal', a.appeal_id, NULL, a.appeal_id, g.grading_id, a.step_id,
       r.run_id, r.trainee_id, a.filed_by, s.job_family, a.filed_at
FROM appeal a
JOIN mission_grading g ON g.grading_id = a.grading_id
JOIN practice_run r ON r.run_id = g.run_id
JOIN scenario s ON s.scenario_id = r.scenario_id
WHERE r.test_mode = FALSE AND NOT EXISTS (SELECT 1 FROM expert_resolution e WHERE e.appeal_id = a.appeal_id);

-- 실습 단위 객관 득점률 (FR-261~263, P2-R8). v_objective_rate 와 같은 식을 배정과 무관하게
CREATE OR REPLACE VIEW v_run_objective_rate AS
SELECT r.run_id,
       SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.score END) AS obtained,
       SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END) AS possible,
       CASE WHEN SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END) > 0
            THEN ROUND(100 * SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.score END)
                       / SUM(CASE WHEN e.step_type IN ('branch','form') THEN e.rubric_max_score END), 2) END AS rate_pct,
       (SELECT COUNT(*) FROM scenario_mission m WHERE m.version_id = r.version_id) AS missions_total,
       COUNT(DISTINCT g.grading_id) AS missions_graded
FROM practice_run r
LEFT JOIN mission_grading g ON g.run_id = r.run_id
LEFT JOIN v_effective_line e ON e.grading_id = g.grading_id
GROUP BY r.run_id, r.version_id;
