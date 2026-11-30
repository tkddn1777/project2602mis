// M10 채점 (US4, FR-056, A10, T090). 분기·입력 폼은 Rubric 과 모범 답안 완전 일치, 서술만 AI 보조 평가.
// 부분 채점 없음. Rubric 없는 단계가 하나라도 있으면 미션 전체 미채점(G6). 서술 평가 실패·공급원 미승인은 평가 보류(G7).
// 쓰기 소유: mission_grading, grading_line, appeal, expert_resolution, grading_missing_criterion, resolution_missing_criterion
import { db } from '../../platform/db.js'
import type { LlmMode, NarrativeResult } from '../../adapters/llm/index.js'
import { CITE_CONSTRAINT, providerApproved, transmit } from '../m14-llm-gateway/gateway.service.js'
import { raiseGate } from '../m13-evidence/gate.service.js'
import { inputsOf, latestNormalAttempts, linkedClauses, ruleCorrect } from '../m09-feedback/feedback.service.js'
import { loadVersion } from '../m06-authoring/version.read.js'

// 실습 경로 위의 단계별 최신 정상 제출. 피드백·진행 표시와 같은 기준을 쓴다 (FR-201)
export const pathAttempts = latestNormalAttempts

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
      const items = await db.rows<{ criterion_id: number; item_no: number; label: string }>('SELECT criterion_id, item_no, label FROM rubric_criterion WHERE step_id=? ORDER BY item_no', [s.step_id])
      const payload = { constraint: CITE_CONSTRAINT, criteria: s.rubric_criteria!, criteriaItems: items.map((i) => ({ itemNo: i.item_no, label: i.label })), maxScore: s.rubric_max_score!, answer: inputs.answer ?? '', clauses: clauses.map((c) => ({ id: c.clause_id, code: c.clause_code, body: c.body })) }
      const res = await transmit<NarrativeResult>('narrative', { lineId }, payload, (a) => a.evaluateNarrative(payload, { mode: opts.llmMode, oracle: { modelAnswer: s.model_answer } }))
      const missingNos = res.status === 'ok' ? [...new Set(res.data.missingItems ?? [])] : []
      // 빠진 항목은 이 단계에 등록된 항목만 (원칙 I·IV). 아니면 평가 보류
      const itemsOk = missingNos.every((n) => items.some((i) => i.item_no === n))
      const ok = res.status === 'ok' && itemsOk && res.data.score >= 0 && res.data.score <= s.rubric_max_score! && clauses.some((c) => c.clause_id === res.data.clauseId)
      if (ok && res.status === 'ok') {
        const code = clauses.find((c) => c.clause_id === res.data.clauseId)?.clause_code ?? ''
        const miss = items.filter((i) => missingNos.includes(i.item_no))
        const reason = res.data.score === s.rubric_max_score ? null
          : miss.length ? `빠진 기준: ${miss.map((m) => m.label).join(', ')} (${code})`
          : items.length ? `${res.data.reason}` : `${res.data.reason} · 이 판은 평가 기준이 항목으로 나뉘어 있지 않습니다`
        await db.exec("UPDATE grading_line SET line_status='scored', score=?, deduction_reason=?, basis_clause_id=? WHERE line_id=?",
          [res.data.score, reason, res.data.clauseId, lineId])
        for (const m of miss) await db.exec('INSERT INTO grading_missing_criterion (line_id, criterion_id) VALUES (?,?)', [lineId, m.criterion_id])
      } else {
        await raiseGate(db, 'G7', lineId, res.status === 'ok' ? (itemsOk ? 'AI 평가 결과가 배점·연결 조문 조건을 벗어남' : 'AI 평가가 등록되지 않은 평가 기준 항목을 가리킴') : `서술 AI 보조 평가 실패(${res.status})`)
      }
    }
  }
  return out
}

export interface GradingHead {
  grading_id: number; run_id: number; mission_id: number; mission_no: number; submitted_at: string; confirmed_at: string | null
  grading_status: string; display_status: string; appeal_pending: number; expert_confirmed: number; trainee_id: number; trainee: string
  scenario_id: number; code: string; title: string; job_family: string; version_no: number; version_id: number; ended_at: string | null; test_mode: number
}
// 채점 결과 표시 (S5-A): 상태·점수는 v_grading_status·v_effective_line 기준. 모범 답안은 넣지 않는다
export async function gradingView(gradingId: number) {
  const g = await db.one<GradingHead>(`SELECT g.grading_id, g.run_id, g.mission_id, m.mission_no, g.submitted_at, g.confirmed_at,
      gs.grading_status, gs.display_status, gs.appeal_pending, gs.expert_confirmed, r.trainee_id, p.display_name_masked AS trainee,
      s.scenario_id, s.code, s.title, s.job_family, v.version_no, r.version_id, r.ended_at, r.test_mode
    FROM mission_grading g JOIN v_grading_status gs ON gs.grading_id=g.grading_id JOIN practice_run r ON r.run_id=g.run_id
    JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario s ON s.scenario_id=r.scenario_id JOIN scenario_mission m ON m.mission_id=g.mission_id
    JOIN v_user_public p ON p.user_id=r.trainee_id WHERE g.grading_id=?`, [gradingId])
  if (!g) return null
  const lines = await db.rows<{ line_id: number; step_id: number; step_no: number; step_type: string; score: number | null; rubric_max_score: number; line_status: string; resolution_id: number | null
    missingCriteria?: { itemNo: number; label: string }[]; criteriaItemized?: boolean }>(`SELECT e.line_id, e.step_id, st.step_no, e.step_type, t.task_name, st.rubric_criteria, e.rubric_max_score,
      e.evaluator, e.line_status, e.original_status, e.score, e.original_score, e.deduction_reason, e.original_reason, e.expert_confirmed, e.resolution_id,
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
  // 2차 (FR-266): 빠진 평가 기준 항목. 전문가 확정에 고른 항목이 있으면 그것을, 없으면 채점 때 기록
  for (const l of lines) {
    if (l.step_type !== 'narrative') continue
    const items = await db.num('SELECT COUNT(*) FROM rubric_criterion WHERE step_id=?', [l.step_id])
    l.criteriaItemized = items > 0
    const byRes = l.resolution_id ? await db.rows<{ itemNo: number; label: string }>('SELECT c.item_no AS itemNo, c.label FROM resolution_missing_criterion m JOIN rubric_criterion c ON c.criterion_id=m.criterion_id WHERE m.resolution_id=? ORDER BY c.item_no', [l.resolution_id]) : []
    l.missingCriteria = byRes.length ? byRes : await db.rows<{ itemNo: number; label: string }>('SELECT c.item_no AS itemNo, c.label FROM grading_missing_criterion m JOIN rubric_criterion c ON c.criterion_id=m.criterion_id WHERE m.line_id=? ORDER BY c.item_no', [l.line_id])
  }
  // 2차 (FR-261~265, P2-R8): 수료 기준 대비. 기준값은 completion_criteria 에서만 읽는다(원칙 IV)
  const cc = await db.one<{ objective_rate_pct: number; decided_by: string; decided_at: string }>('SELECT objective_rate_pct, decided_by, decided_at FROM completion_criteria ORDER BY effective_from DESC, criteria_id DESC LIMIT 1')
  const runRate = await db.one<{ rate_pct: number | null; missions_total: number; missions_graded: number }>('SELECT rate_pct, missions_total, missions_graded FROM v_run_objective_rate WHERE run_id=?', [g.run_id])
  const objMax = sum(obj, 'rubric_max_score')
  const missionRate = objMax > 0 ? Math.round((10000 * sum(obj, 'score')) / objMax) / 100 : null
  const runStatuses = await db.rows<{ display_status: string }>('SELECT display_status FROM v_grading_status WHERE run_id=?', [g.run_id])
  const scenarioComplete = !!runRate && Number(runRate.missions_graded) >= Number(runRate.missions_total)
  const PENDING: Record<string, string> = { ungraded_g6: '미채점(Rubric 미등록)', narrative_withheld_g7: '서술 평가 보류(전문가 확정 대기)', appeal_pending: '이의 검토 대기', grading: '채점 중' }
  const pendingOwn = PENDING[g.display_status]
  const pendingRun = runStatuses.map((x) => PENDING[x.display_status]).find(Boolean)
  const scenarioRate = runRate?.rate_pct == null ? null : Number(runRate.rate_pct)
  const pendingReason = pendingOwn ?? pendingRun ?? (!scenarioComplete ? '같은 실습의 다른 미션 채점이 끝나지 않음' : scenarioRate == null || !cc ? '득점률을 산출할 수 없음' : null)
  const rate = {
    mission: missionRate, scenario: scenarioRate, scenarioComplete, missionsTotal: Number(runRate?.missions_total ?? 0),
    verdict: pendingReason ? 'pending' : scenarioRate! >= cc!.objective_rate_pct ? 'met' : 'unmet', pendingReason
  }
  return {
    ...g, lines, steps, appeal: appeal ?? null, events, testMode: !!g.test_mode,
    criteria: cc ? { pct: cc.objective_rate_pct, decidedBy: cc.decided_by, decidedAt: cc.decided_at } : null, rate,
    objective: { score: sum(obj, 'score'), max: sum(obj, 'rubric_max_score') },
    narrative: { score: nar.filter((l) => l.line_status === 'scored').reduce((a, l) => a + Number(l.score ?? 0), 0), max: sum(nar, 'rubric_max_score'), withheld: nar.some((l) => l.line_status === 'withheld') }
  }
}
