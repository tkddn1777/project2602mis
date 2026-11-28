// M11 성과 집계·수료 판정 (US6, FR-070~076, T113~T115). 표만 제공하고 차트는 두지 않는다.
// 판정은 항상 새 이력이며 강제 승인 인자가 없다. 적용 기준은 criteria_id 로 참조한다.
// 쓰기 소유: completion_judgment, judgment_unmet_item (completion_criteria 는 마이그레이션으로만 추가)
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { badRequest, notFound } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'
import { clearGate, raiseGate } from '../m13-evidence/gate.service.js'

export const completion = Router()
const STATUS_TEXT: Record<string, string> = { ungraded_g6: '미채점(G6)', narrative_withheld_g7: '서술 평가 보류(G7)', appeal_pending: '이의 검토 대기', grading: '채점 중' }

async function criteria() {
  return db.one<{ criteria_id: number; objective_rate_pct: number; decided_by: string; decided_at: string; source_note: string }>(
    'SELECT criteria_id, objective_rate_pct, decided_by, decided_at, source_note FROM completion_criteria ORDER BY effective_from DESC, criteria_id DESC LIMIT 1')
}
completion.get('/completion-criteria', requirePermission('completion.manage'), async (_req, res) => res.json(await criteria()))

// 배정별 판정 입력 계산 (FR-072): 전 시나리오 이수, 대기 건 0, 시나리오별 객관 득점률 기준 이상
async function evaluate(assignmentId: number) {
  const c = (await criteria())!
  const scen = await db.rows<{ scenario_id: number; code: string; title: string }>(`SELECT s.scenario_id, s.code, s.title FROM session_assignment sa
    JOIN training_session ts ON ts.training_session_id=sa.training_session_id JOIN curriculum_item ci ON ci.curriculum_id=ts.curriculum_id
    JOIN scenario_version v ON v.version_id=ci.version_id JOIN scenario s ON s.scenario_id=v.scenario_id WHERE sa.assignment_id=? ORDER BY s.code`, [assignmentId])
  const targets = await db.rows<{ scenario_id: number; run_id: number; display_status: string; rate_pct: number | null; possible: number | null }>(`SELECT t.scenario_id, t.run_id, d.display_status, o.rate_pct, o.possible
    FROM v_judgment_target_run t JOIN v_run_display d ON d.run_id=t.run_id LEFT JOIN v_objective_rate o ON o.assignment_id=t.assignment_id AND o.run_id=t.run_id
    WHERE t.assignment_id=?`, [assignmentId])
  const items: string[] = []
  const perScenario = scen.map((s) => {
    const t = targets.find((x) => x.scenario_id === s.scenario_id)
    if (!t) items.push(`${s.code} ${s.title}: 이수하지 않음`)
    else if (t.display_status !== 'normal') items.push(`${s.code} ${s.title}: ${STATUS_TEXT[t.display_status] ?? t.display_status} 건이 남아 있음`)
    else if (t.rate_pct == null || Number(t.rate_pct) < c.objective_rate_pct) items.push(`${s.code} ${s.title}: 객관 항목 득점률 ${t.rate_pct == null ? '산출 불가' : Number(t.rate_pct) + '%'} (기준 ${c.objective_rate_pct}%)`)
    return { ...s, run_id: t?.run_id ?? null, display_status: t?.display_status ?? 'not_done', rate_pct: t?.rate_pct == null ? null : Number(t.rate_pct) }
  })
  return { criteria: c, items, perScenario }
}

async function judge(assignmentId: number, by: number) {
  const e = await evaluate(assignmentId)
  return tx(async (c) => {
    const prev = await c.rows<{ judgment_id: number }>('SELECT judgment_id FROM completion_judgment WHERE assignment_id=?', [assignmentId])
    const jid = (await c.exec('INSERT INTO completion_judgment (assignment_id, judged_by, result, criteria_id) VALUES (?,?,?,?)', [assignmentId, by, e.items.length ? 'unmet' : 'met', e.criteria.criteria_id])).insertId
    let n = 0
    for (const t of e.items) await c.exec('INSERT INTO judgment_unmet_item (judgment_id, item_no, item_text) VALUES (?,?,?)', [jid, ++n, t])
    // 새 판정이 이전 판정을 대체한다: 이전 미충족(G8)은 재판정이라는 해소 행위의 결과로 닫는다
    for (const p of prev) await clearGate(c, 'G8', p.judgment_id, by)
    if (e.items.length) await raiseGate(c, 'G8', jid, e.items.join(' / '))
    return { judgmentId: jid, result: e.items.length ? 'unmet' : 'met', unmet: e.items }
  })
}

// 과정의 배정별 표 (S6). 재판정 대상(판정 후 점수 변경)과 '재판정 결과 미충족'을 글자로 표시한다
async function completionRows(where: string, p: unknown[]) {
  const rows = await db.rows<{ assignment_id: number; trainee_id: number; judged_at: string | null; judgment_id: number | null }>(`SELECT k.*, p.display_name_masked AS trainee, p.job_family, ts.name AS session_name,
      lj.judgment_id, lj.judged_at, (SELECT COUNT(*) FROM completion_judgment j WHERE j.assignment_id=k.assignment_id) AS judgment_count,
      (SELECT e.event_id FROM gate_event e WHERE e.gate_code='G8' AND e.subject_id=lj.judgment_id AND e.cleared_at IS NULL) AS g8_event_id,
      (SELECT COUNT(*) FROM work_request w JOIN gate_event e ON e.event_id=w.event_id WHERE e.gate_code='G8' AND e.subject_id=lj.judgment_id) AS extra_requested,
      (SELECT COUNT(*) FROM certificate_issue c WHERE c.judgment_id=lj.judgment_id) AS issue_attempts,
      (SELECT c.external_ref FROM certificate_issue c JOIN completion_judgment j ON j.judgment_id=c.judgment_id WHERE j.assignment_id=k.assignment_id AND c.result='issued' LIMIT 1) AS certificate_ref
    FROM v_assignment_kpi k JOIN v_user_public p ON p.user_id=k.trainee_id JOIN training_session ts ON ts.training_session_id=k.training_session_id
    LEFT JOIN v_latest_judgment lj ON lj.assignment_id=k.assignment_id WHERE ${where} ORDER BY k.assignment_id`, p)
  const out = []
  for (const r of rows) {
    const e = await evaluate(r.assignment_id)
    const changed = r.judged_at ? await db.num(`SELECT COUNT(*) FROM practice_run pr JOIN mission_grading g ON g.run_id=pr.run_id
        LEFT JOIN grading_line l ON l.grading_id=g.grading_id LEFT JOIN expert_resolution er ON er.line_id=l.line_id
        LEFT JOIN appeal a ON a.grading_id=g.grading_id LEFT JOIN expert_resolution ea ON ea.appeal_id=a.appeal_id
        WHERE pr.trainee_id=? AND (g.submitted_at>? OR er.resolved_at>? OR ea.resolved_at>?)`, [r.trainee_id, r.judged_at, r.judged_at, r.judged_at]) : 0
    const unmet = r.judgment_id ? await db.rows('SELECT item_no, item_text FROM judgment_unmet_item WHERE judgment_id=? ORDER BY item_no', [r.judgment_id]) : []
    out.push({ ...r, scenarios: e.perScenario, preview_unmet: e.items, unmet, needs_rejudge: changed > 0 })
  }
  return out
}
completion.get('/curricula/:id/completion', requirePermission('completion.manage'), async (req, res) => {
  const id = Number(req.params.id)
  const c = await db.one('SELECT curriculum_id, name, job_family FROM curriculum WHERE curriculum_id=?', [id])
  if (!c) throw notFound()
  res.json({ curriculum: c, criteria: await criteria(), rows: await completionRows('k.curriculum_id=?', [id]) })
})
completion.get('/training-sessions/:id/kpi', requirePermission('completion.manage'), async (req, res) => {
  res.json(await completionRows('k.training_session_id=?', [Number(req.params.id)]))
})
completion.get('/assignments/:id/kpi', requirePermission('completion.manage'), async (req, res) => {
  const id = Number(req.params.id)
  const [row] = await completionRows('k.assignment_id=?', [id])
  if (!row) throw notFound()
  const judgments = await db.rows(`SELECT j.judgment_id, j.result, j.judged_at, p.display_name_masked AS judged_by, cc.objective_rate_pct, cc.source_note,
      (SELECT GROUP_CONCAT(u.item_text ORDER BY u.item_no SEPARATOR ' / ') FROM judgment_unmet_item u WHERE u.judgment_id=j.judgment_id) AS unmet
    FROM completion_judgment j JOIN v_user_public p ON p.user_id=j.judged_by JOIN completion_criteria cc ON cc.criteria_id=j.criteria_id WHERE j.assignment_id=? ORDER BY j.judgment_id DESC`, [id])
  const issues = await db.rows(`SELECT c.issue_id, c.judgment_id, c.result, c.attempted_at, c.external_ref, c.failure_detail, p.display_name_masked AS attempted_by
    FROM certificate_issue c JOIN completion_judgment j ON j.judgment_id=c.judgment_id JOIN v_user_public p ON p.user_id=c.attempted_by WHERE j.assignment_id=? ORDER BY c.issue_id DESC`, [id])
  res.json({ ...row, judgments, issues })
})

// 수료 판정·재판정: 항상 새 이력 (FR-073). 일괄 판정은 assignmentIds 로
completion.post('/assignments/:id/approve', requirePermission('completion.manage'), async (req, res) => {
  const id = Number(req.params.id)
  if (!(await db.one('SELECT 1 FROM session_assignment WHERE assignment_id=?', [id]))) throw notFound()
  res.status(201).json(await judge(id, req.auth!.userId))
})
completion.post('/judgments', requirePermission('completion.manage'), async (req, res) => {
  const ids: number[] = Array.isArray(req.body?.assignmentIds) ? req.body.assignmentIds.map(Number) : []
  if (!ids.length) throw badRequest('판정할 배정을 고르세요')
  const out = []
  for (const id of ids) out.push({ assignmentId: id, ...(await judge(id, req.auth!.userId)) })
  res.status(201).json(out)
})
