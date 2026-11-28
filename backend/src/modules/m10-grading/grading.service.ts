// M10 채점 (US4, FR-056, A10, T090). 분기·입력 폼은 Rubric 과 모범 답안 완전 일치, 서술만 AI 보조 평가.
// 부분 채점 없음. Rubric 없는 단계가 하나라도 있으면 미션 전체 미채점(G6). 서술 평가 실패·공급원 미승인은 평가 보류(G7).
// 쓰기 소유: mission_grading, grading_line, appeal, expert_resolution
import { db } from '../../platform/db.js'
import type { LlmMode, NarrativeResult } from '../../adapters/llm/index.js'
import { CITE_CONSTRAINT, providerApproved, transmit } from '../m14-llm-gateway/gateway.service.js'
import { raiseGate } from '../m13-evidence/gate.service.js'
import { inputsOf, linkedClauses, ruleCorrect } from '../m09-feedback/feedback.service.js'
import { loadVersion } from '../m06-authoring/version.read.js'

// 실습 경로 위의 단계별 최신 정상 제출
export async function pathAttempts(runId: number): Promise<Map<number, { attempt_id: number; choice_id: number | null }>> {
  const r = await db.rows<{ step_id: number; attempt_id: number; choice_id: number | null }>(`SELECT a.step_id, a.attempt_id, a.choice_id FROM step_attempt a
    WHERE a.run_id=? AND NOT EXISTS (SELECT 1 FROM validation_error e WHERE e.attempt_id=a.attempt_id)
      AND a.attempt_id = (SELECT MAX(b.attempt_id) FROM step_attempt b WHERE b.run_id=a.run_id AND b.step_id=a.step_id
                          AND NOT EXISTS (SELECT 1 FROM validation_error e2 WHERE e2.attempt_id=b.attempt_id))`, [runId])
  return new Map(r.map((x) => [x.step_id, { attempt_id: x.attempt_id, choice_id: x.choice_id }]))
}

export async function gradeRun(runId: number, opts: { llmMode?: LlmMode; path: number[] }) {
  const run = await db.one<{ version_id: number }>('SELECT version_id FROM practice_run WHERE run_id=?', [runId])
  const v = (await loadVersion(run!.version_id, { answers: true }))!
  const attempts = await pathAttempts(runId)
  const out: number[] = []
  for (const m of v.missions) {
    const visited = m.steps.filter((s) => opts.path.includes(s.step_id))
    if (!visited.length) continue
    const gradingId = (await db.exec('INSERT INTO mission_grading (run_id, mission_id) VALUES (?,?)', [runId, m.mission_id])).insertId
    out.push(gradingId)
    if (m.steps.some((s) => s.rubric_criteria == null)) {
      const missing = m.steps.filter((s) => s.rubric_criteria == null).map((s) => s.step_no).join(', ')
      await raiseGate(db, 'G6', gradingId, `Rubric 미등록 단계: ${missing}`)
      continue
    }
    for (const s of visited) {
      const at = attempts.get(s.step_id)!
      const inputs = await inputsOf(at.attempt_id)
      const clause = s.clauses[0]!
      if (s.step_type !== 'narrative') {
        const label = s.choices.find((c) => c.choice_id === at.choice_id)?.label ?? null
        const r = ruleCorrect(s.step_type, s.model_answer ?? null, label, inputs)
        const fieldLabel = (k: string) => v.clone_screens.find((c) => c.screen_key === s.clone_screen_key)?.fields.find((f) => f.field_key === k)?.label ?? k
        const reason = r.correct ? null : s.step_type === 'branch' ? `선택한 처리('${label}')가 기준과 다릅니다` : `입력값이 기준과 다릅니다: ${r.wrongFields.map(fieldLabel).join(', ') || '모범 답안 미등록'}`
        await db.exec("INSERT INTO grading_line (grading_id, step_id, line_status, evaluator, score, deduction_reason, basis_clause_id) VALUES (?,?,'scored','rule',?,?,?)",
          [gradingId, s.step_id, r.correct ? s.rubric_max_score : 0, reason, clause.clause_id])
        continue
      }
      // 서술: 먼저 보류 행을 만든 뒤 평가에 성공하면 점수를 채운다 (전송 기록이 채점 행을 가리킨다)
      const lineId = (await db.exec("INSERT INTO grading_line (grading_id, step_id, line_status, evaluator) VALUES (?,?,'withheld','llm')", [gradingId, s.step_id])).insertId
      if (!(await providerApproved())) { await raiseGate(db, 'G7', lineId, 'AI 공급원 보안성 검토 통과 기록 없음: 전송하지 않음'); continue }
      const clauses = await linkedClauses(s.step_id)
      const payload = { constraint: CITE_CONSTRAINT, criteria: s.rubric_criteria!, maxScore: s.rubric_max_score!, answer: inputs.answer ?? '', clauses: clauses.map((c) => ({ id: c.clause_id, code: c.clause_code, body: c.body })) }
      const res = await transmit<NarrativeResult>('narrative', { lineId }, payload, (a) => a.evaluateNarrative(payload, { mode: opts.llmMode, oracle: { modelAnswer: s.model_answer } }))
      const ok = res.status === 'ok' && res.data.score >= 0 && res.data.score <= s.rubric_max_score! && clauses.some((c) => c.clause_id === res.data.clauseId)
      if (ok && res.status === 'ok') {
        await db.exec("UPDATE grading_line SET line_status='scored', score=?, deduction_reason=?, basis_clause_id=? WHERE line_id=?",
          [res.data.score, res.data.score === s.rubric_max_score ? null : res.data.reason, res.data.clauseId, lineId])
      } else {
        await raiseGate(db, 'G7', lineId, res.status === 'ok' ? 'AI 평가 결과가 배점·연결 조문 조건을 벗어남' : `서술 AI 보조 평가 실패(${res.status})`)
      }
    }
  }
  return out
}

export interface GradingHead {
  grading_id: number; run_id: number; mission_id: number; mission_no: number; submitted_at: string; confirmed_at: string | null
  grading_status: string; display_status: string; appeal_pending: number; expert_confirmed: number; trainee_id: number; trainee: string
  scenario_id: number; code: string; title: string; job_family: string; version_no: number; version_id: number; ended_at: string | null
}
// 채점 결과 표시 (S5-A): 상태·점수는 v_grading_status·v_effective_line 기준. 모범 답안은 넣지 않는다
export async function gradingView(gradingId: number) {
  const g = await db.one<GradingHead>(`SELECT g.grading_id, g.run_id, g.mission_id, m.mission_no, g.submitted_at, g.confirmed_at,
      gs.grading_status, gs.display_status, gs.appeal_pending, gs.expert_confirmed, r.trainee_id, p.display_name_masked AS trainee,
      s.scenario_id, s.code, s.title, s.job_family, v.version_no, r.version_id, r.ended_at
    FROM mission_grading g JOIN v_grading_status gs ON gs.grading_id=g.grading_id JOIN practice_run r ON r.run_id=g.run_id
    JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario s ON s.scenario_id=r.scenario_id JOIN scenario_mission m ON m.mission_id=g.mission_id
    JOIN v_user_public p ON p.user_id=r.trainee_id WHERE g.grading_id=?`, [gradingId])
  if (!g) return null
  const lines = await db.rows<{ line_id: number; step_id: number; step_no: number; step_type: string; score: number | null; rubric_max_score: number; line_status: string }>(`SELECT e.line_id, e.step_id, st.step_no, e.step_type, t.task_name, st.rubric_criteria, e.rubric_max_score,
      e.evaluator, e.line_status, e.original_status, e.score, e.original_score, e.deduction_reason, e.original_reason, e.expert_confirmed,
      c.clause_code, c.body AS clause_body, er.resolved_at AS confirmed_at
    FROM v_effective_line e JOIN scenario_step st ON st.step_id=e.step_id JOIN version_task vt ON vt.version_task_id=st.version_task_id
    JOIN task_candidate t ON t.candidate_id=vt.candidate_id LEFT JOIN sop_clause c ON c.clause_id=e.basis_clause_id
    LEFT JOIN expert_resolution er ON er.resolution_id=e.resolution_id WHERE e.grading_id=? ORDER BY st.step_no`, [gradingId])
  const steps = await db.rows('SELECT s.step_id, s.step_no, s.step_type, s.rubric_max_score, (s.rubric_criteria IS NOT NULL) AS has_rubric FROM scenario_step s WHERE s.mission_id=? ORDER BY s.step_no', [g.mission_id])
  const appeal = await db.one(`SELECT a.appeal_id, a.step_id, s.step_no, a.note, a.filed_at, er.decision, er.score, er.reason, er.resolved_at
    FROM appeal a JOIN scenario_step s ON s.step_id=a.step_id LEFT JOIN expert_resolution er ON er.appeal_id=a.appeal_id WHERE a.grading_id=?`, [gradingId])
  const obj = lines.filter((l) => l.step_type !== 'narrative')
  const nar = lines.filter((l) => l.step_type === 'narrative')
  const sum = (ls: typeof lines, k: 'score' | 'rubric_max_score') => ls.reduce((a, l) => a + Number(l[k] ?? 0), 0)
  const events = await db.rows(`SELECT event_id, gate_code, detail, raised_at, cleared_at FROM gate_event
    WHERE (gate_code='G6' AND subject_id=?) OR (gate_code='G7' AND subject_id IN (SELECT line_id FROM grading_line WHERE grading_id=?)) ORDER BY event_id`, [gradingId, gradingId])
  return {
    ...g, lines, steps, appeal: appeal ?? null, events,
    objective: { score: sum(obj, 'score'), max: sum(obj, 'rubric_max_score') },
    narrative: { score: nar.filter((l) => l.line_status === 'scored').reduce((a, l) => a + Number(l.score ?? 0), 0), max: sum(nar, 'rubric_max_score'), withheld: nar.some((l) => l.line_status === 'withheld') }
  }
}
