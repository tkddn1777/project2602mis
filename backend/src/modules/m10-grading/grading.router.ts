// M10 채점 결과·이의·전문가 확정 (US4·US7, FR-056~066, T091~T093, T099, T100).
// 관리자는 조회와 Rubric 등록 요청만 한다. 점수 확정은 담당 직무 전문가만 (원칙 II).
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { badRequest, conflict, forbidden, HttpError, notFound } from '../../platform/errors.js'
import { isOverdue, toHolidaySet } from '../../platform/business-days.js'
import { requireAuth, requirePermission } from '../../platform/session.js'
import { can } from '../../platform/rbac.js'
import { clearGate, gateBlock } from '../m13-evidence/gate.service.js'
import { gradingView } from './grading.service.js'
import { inputsOf } from '../m09-feedback/feedback.service.js'

export const grading = Router()

// 본인 결과(신입사원). 관리자는 예외 건(미채점·이의·보류)만 마스킹 이름으로
grading.get('/mission-gradings', requireAuth, async (req, res) => {
  const a = req.auth!
  // 본인 결과: 신입사원, 또는 시험 환경에서 실습 권한을 가진 관리자·IT(시험 모드 결과만 있음, FR-213)
  if (a.activeRole === 'trainee' || (a.activeRole !== 'admin' && can(a.activeRole, 'result.own.read'))) {
    return res.json(await db.rows(`SELECT g.grading_id, g.run_id, s.code, s.title, v.version_no, m.mission_no, g.submitted_at, g.confirmed_at, gs.display_status, gs.expert_confirmed,
        (SELECT SUM(e.score) FROM v_effective_line e WHERE e.grading_id=g.grading_id AND e.line_status='scored') AS score,
        (SELECT SUM(e.rubric_max_score) FROM v_effective_line e WHERE e.grading_id=g.grading_id) AS max_score, r.test_mode
      FROM mission_grading g JOIN v_grading_status gs ON gs.grading_id=g.grading_id JOIN practice_run r ON r.run_id=g.run_id
      JOIN scenario s ON s.scenario_id=r.scenario_id JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario_mission m ON m.mission_id=g.mission_id
      WHERE r.trainee_id=? ORDER BY g.grading_id DESC`, [a.userId]))
  }
  // 관리자는 1차와 같이 예외 건 목록. 시험 환경에서 본인 시험 결과는 ?mine=1 (FR-213)
  if (a.activeRole === 'admin' && req.query.mine === '1' && can('admin', 'result.own.read')) {
    return res.json(await db.rows(`SELECT g.grading_id, g.run_id, s.code, s.title, v.version_no, m.mission_no, g.submitted_at, g.confirmed_at, gs.display_status, gs.expert_confirmed, r.test_mode,
        (SELECT SUM(e.score) FROM v_effective_line e WHERE e.grading_id=g.grading_id AND e.line_status='scored') AS score,
        (SELECT SUM(e.rubric_max_score) FROM v_effective_line e WHERE e.grading_id=g.grading_id) AS max_score
      FROM mission_grading g JOIN v_grading_status gs ON gs.grading_id=g.grading_id JOIN practice_run r ON r.run_id=g.run_id JOIN scenario s ON s.scenario_id=r.scenario_id
      JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario_mission m ON m.mission_id=g.mission_id WHERE r.trainee_id=? ORDER BY g.grading_id DESC`, [a.userId]))
  }
  if (a.activeRole === 'admin') return res.json(await adminList())
  throw forbidden('현재 역할로는 채점 결과 목록을 볼 수 없습니다')
})

async function holidays() { return toHolidaySet(await db.rows<{ holiday_date: string }>('SELECT holiday_date FROM holiday')) }
async function adminList() {
  const h = await holidays()
  const list = await db.rows<{ occurred_at: string; display_status: string }>(`SELECT g.grading_id, p.display_name_masked AS trainee, s.code, s.title, s.job_family, v.version_no, gs.display_status, g.submitted_at,
      COALESCE((SELECT a.filed_at FROM appeal a WHERE a.grading_id=g.grading_id), g.submitted_at) AS occurred_at,
      (SELECT e.event_id FROM gate_event e WHERE e.gate_code='G6' AND e.subject_id=g.grading_id AND e.cleared_at IS NULL) AS g6_event_id,
      (SELECT COUNT(*) FROM work_request w JOIN gate_event e ON e.event_id=w.event_id WHERE e.gate_code='G6' AND e.subject_id=g.grading_id) AS rubric_requested
    FROM mission_grading g JOIN v_grading_status gs ON gs.grading_id=g.grading_id JOIN practice_run r ON r.run_id=g.run_id
    JOIN v_user_public p ON p.user_id=r.trainee_id JOIN scenario s ON s.scenario_id=r.scenario_id JOIN scenario_version v ON v.version_id=r.version_id
    WHERE gs.display_status IN ('ungraded_g6','appeal_pending','narrative_withheld_g7') AND r.test_mode = FALSE ORDER BY g.grading_id DESC`)
  const now = new Date()
  return list.map((x) => ({ ...x, delayed: x.display_status !== 'ungraded_g6' && isOverdue(new Date(x.occurred_at.replace(' ', 'T')), now, h, config.expertDelayBusinessDays) }))
}
grading.get('/admin/gradings', requirePermission('grading.admin.read'), async (_req, res) => res.json(await adminList()))

grading.get('/mission-gradings/:id', requireAuth, async (req, res) => {
  const a = req.auth!
  const g = await gradingView(Number(req.params.id))
  if (!g) throw notFound()
  const own = g.trainee_id === a.userId && can(a.activeRole, 'result.own.read')
  const adminOk = a.activeRole === 'admin'
  const expertOk = a.activeRole === 'expert' && a.expertJobs.includes(String(g.job_family)) && g.trainee_id !== a.userId
  if (!own && !adminOk && !expertOk) throw forbidden('본인의 채점 결과만 볼 수 있습니다')
  res.json({ ...g, viewer: own ? 'owner' : a.activeRole })
})

// 같은 시나리오의 직전 결과와 비교 (재실습 확인용, 본인만)
grading.post('/mission-gradings/compare', requirePermission('result.own.read'), async (req, res) => {
  const ids: number[] = Array.isArray(req.body?.gradingIds) ? req.body.gradingIds.map(Number).slice(0, 2) : []
  if (ids.length !== 2) throw badRequest('비교할 채점 결과 2건을 고르세요')
  const vs = await Promise.all(ids.map((i) => gradingView(i)))
  if (vs.some((v) => !v || v.trainee_id !== req.auth!.userId)) throw forbidden('본인의 채점 결과만 비교할 수 있습니다')
  res.json(vs.map((v) => ({ grading_id: v!.grading_id, version_no: v!.version_no, display_status: v!.display_status, objective: v!.objective, narrative: v!.narrative })))
})

grading.post('/mission-gradings/:id/confirm', requirePermission('result.own.read'), async (req, res) => {
  const g = await gradingView(Number(req.params.id))
  if (!g || g.trainee_id !== req.auth!.userId) throw notFound()
  if (g.grading_status === 'ungraded_g6') throw await gateBlock('G6', 'Rubric 미등록으로 채점하지 않아 결과 확인 대상이 없습니다')
  if (g.confirmed_at) throw conflict('이미 확인 완료한 결과입니다')
  await db.exec('UPDATE mission_grading SET confirmed_at=NOW() WHERE grading_id=?', [g.grading_id])
  res.json({ ok: true })
})

// 판정 오류 신고: 단계 지정과 10~500자 사유, 결과당 1회, 확인 완료 후 불가 (FR-058)
grading.post('/mission-gradings/:id/appeal', requirePermission('result.own.read'), async (req, res) => {
  const g = await gradingView(Number(req.params.id))
  if (!g || g.trainee_id !== req.auth!.userId) throw notFound()
  const stepId = Number(req.body?.stepId), note = String(req.body?.note ?? '').trim()
  if (g.grading_status === 'ungraded_g6') throw await gateBlock('G6', '미채점 결과는 신고할 수 없습니다')
  if (g.confirmed_at) throw conflict('결과 확인을 완료한 뒤에는 신고할 수 없습니다')
  if (g.appeal) throw conflict('이 결과에는 이미 신고했습니다. 처리된 신고는 다시 신고할 수 없습니다 (결과당 1회)')
  if (!g.lines.some((l) => l.step_id === stepId)) throw badRequest('신고할 단계를 고르세요')
  if (note.length < 10 || note.length > 500) throw badRequest('신고 사유는 10~500자로 입력하세요')
  const r = await db.exec('INSERT INTO appeal (grading_id, step_id, filed_by, note) VALUES (?,?,?,?)', [g.grading_id, stepId, req.auth!.userId, note])
  res.status(201).json({ appealId: r.insertId })
})

// ── 전문가 큐 (T100): 담당 직무(여러 직무면 합집합), 3영업일 초과는 지연·맨 위. 자동 부여·재배정 없음 ──
interface QItem { item_kind: 'withheld' | 'appeal'; item_id: number; grading_id: number; step_id: number; run_id: number; trainee_id: number; filed_by: number | null; job_family: string; occurred_at: string }
grading.get('/expert-queue', requirePermission('expert.queue'), async (req, res) => {
  const a = req.auth!
  if (!a.expertJobs.length) return res.json([])
  const h = await holidays(), now = new Date()
  const items = await db.rows<QItem & { delayed?: boolean }>(`SELECT q.*, p.display_name_masked AS trainee, s.code, s.title, v.version_no, st.step_no, st.step_type, st.rubric_max_score
    FROM v_expert_queue q JOIN v_user_public p ON p.user_id=q.trainee_id JOIN practice_run r ON r.run_id=q.run_id
    JOIN scenario s ON s.scenario_id=r.scenario_id JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario_step st ON st.step_id=q.step_id
    WHERE q.job_family IN (?) ORDER BY q.occurred_at`, [a.expertJobs])
  const out = items.map((x) => ({ ...x, own_case: x.trainee_id === a.userId || x.filed_by === a.userId, delayed: isOverdue(new Date(String(x.occurred_at).replace(' ', 'T')), now, h, config.expertDelayBusinessDays) }))
  out.sort((x, y) => Number(y.delayed) - Number(x.delayed) || String(x.occurred_at).localeCompare(String(y.occurred_at)))
  res.json(out)
})

async function queueItem(kind: string, id: number) {
  const q = await db.one<QItem>('SELECT * FROM v_expert_queue WHERE item_kind=? AND item_id=?', [kind, id])
  if (q) return { q, resolved: null }
  // 이미 확정된 건: 기존 확정 결과를 함께 돌려준다
  const r = kind === 'withheld'
    ? await db.one<Record<string, unknown>>('SELECT r.*, p.display_name_masked AS resolved_by_name FROM expert_resolution r JOIN v_user_public p ON p.user_id=r.resolved_by WHERE r.line_id=?', [id])
    : await db.one<Record<string, unknown>>('SELECT r.*, p.display_name_masked AS resolved_by_name FROM expert_resolution r JOIN v_user_public p ON p.user_id=r.resolved_by WHERE r.appeal_id=?', [id])
  return { q: null, resolved: r ?? null }
}
grading.get('/expert-queue/:kind/:id', requirePermission('expert.queue'), async (req, res) => {
  const kind = String(req.params.kind), id = Number(req.params.id)
  const { q, resolved } = await queueItem(kind, id)
  if (!q && !resolved) throw notFound()
  const base = q ?? (kind === 'withheld'
    ? await db.one<QItem>(`SELECT 'withheld' item_kind, l.line_id item_id, l.grading_id, l.step_id, g.run_id, r.trainee_id, NULL filed_by, s.job_family, g.submitted_at occurred_at
        FROM grading_line l JOIN mission_grading g ON g.grading_id=l.grading_id JOIN practice_run r ON r.run_id=g.run_id JOIN scenario s ON s.scenario_id=r.scenario_id WHERE l.line_id=?`, [id])
    : await db.one<QItem>(`SELECT 'appeal' item_kind, a.appeal_id item_id, a.grading_id, a.step_id, g.run_id, r.trainee_id, a.filed_by, s.job_family, a.filed_at occurred_at
        FROM appeal a JOIN mission_grading g ON g.grading_id=a.grading_id JOIN practice_run r ON r.run_id=g.run_id JOIN scenario s ON s.scenario_id=r.scenario_id WHERE a.appeal_id=?`, [id]))!
  if (!req.auth!.expertJobs.includes(base.job_family)) throw forbidden('담당 직무가 아닌 건입니다')
  const g = await gradingView(base.grading_id)
  const step = await db.one<{ step_no: number; step_type: string; rubric_criteria: string; rubric_max_score: number; situation_text: string | null }>('SELECT step_no, step_type, rubric_criteria, rubric_max_score, situation_text FROM scenario_step WHERE step_id=?', [base.step_id])
  const clauses = await db.rows('SELECT c.clause_id, c.clause_code, c.body FROM step_clause_link l JOIN sop_clause c ON c.clause_id=l.clause_id WHERE l.step_id=? ORDER BY c.clause_code', [base.step_id])
  const att = await db.one<{ attempt_id: number; choice_label: string | null }>(`SELECT a.attempt_id, c.label AS choice_label FROM step_attempt a LEFT JOIN step_choice c ON c.choice_id=a.choice_id
    WHERE a.run_id=? AND a.step_id=? AND NOT EXISTS (SELECT 1 FROM validation_error e WHERE e.attempt_id=a.attempt_id) ORDER BY a.attempt_id DESC LIMIT 1`, [base.run_id, base.step_id])
  const appeal = kind === 'appeal' ? await db.one('SELECT note, filed_at FROM appeal WHERE appeal_id=?', [id]) : null
  const line = g?.lines.find((l) => l.step_id === base.step_id) ?? null
  const rubricItems = await db.rows('SELECT criterion_id, item_no, label FROM rubric_criterion WHERE step_id=? ORDER BY item_no', [base.step_id])
  res.json({
    ...base, own_case: base.trainee_id === req.auth!.userId || base.filed_by === req.auth!.userId, step, clauses, appeal, line, rubricItems,
    submission: att ? { choice: att.choice_label, inputs: await inputsOf(att.attempt_id) } : null,
    grading: g ? { trainee: g.trainee, code: g.code, title: g.title, version_no: g.version_no, display_status: g.display_status } : null, resolved
  })
})

// 확정: 서비스에서 점검한 뒤 trg_resolution_bi 가 한 번 더 막는다. 먼저 확정한 쪽이 유효하고 나중 시도는 409 + 기존 결과 (FR-063)
async function resolve(kind: 'withheld' | 'appeal', id: number, userId: number, jobs: string[], body: { decision?: string; score?: number; clauseId?: number; reason?: string; missingCriterionIds?: number[] }) {
  const { q, resolved } = await queueItem(kind, id)
  if (!q && resolved) throw new HttpError(409, 'already_resolved', '다른 전문가가 먼저 확정했습니다. 기존 확정 결과를 확인하세요', undefined, { existing: resolved })
  if (!q) throw notFound()
  if (!jobs.includes(q.job_family)) throw forbidden('담당 직무가 아닌 건은 확정할 수 없습니다')
  if (q.trainee_id === userId || q.filed_by === userId) throw forbidden('본인의 실습이나 본인이 신고한 건은 확정할 수 없습니다(활성 역할과 무관)')
  const reason = String(body.reason ?? '').trim()
  if (!reason) throw badRequest('확정 사유를 입력하세요')
  const decision = kind === 'withheld' ? 'score' : body.decision
  if (kind === 'appeal' && decision !== 'keep' && decision !== 'change') throw badRequest('이의 처리는 유지 또는 변경입니다')
  const needScore = decision !== 'keep'
  const step = await db.one<{ rubric_max_score: number | null }>('SELECT rubric_max_score FROM scenario_step WHERE step_id=?', [q.step_id])
  if (needScore) {
    const s = Number(body.score)
    if (!Number.isInteger(s) || s < 0) throw badRequest('점수는 0 이상의 정수입니다')
    if (step?.rubric_max_score == null) throw badRequest('Rubric 이 없는 단계에는 점수를 직접 부여할 수 없습니다')
    if (s > step.rubric_max_score) throw badRequest(`점수는 배점(${step.rubric_max_score}점)을 넘을 수 없습니다`)
    if (!(await db.one('SELECT 1 FROM step_clause_link WHERE step_id=? AND clause_id=?', [q.step_id, Number(body.clauseId)]))) throw badRequest('근거 조문은 해당 단계에 연결된 조문만 고를 수 있습니다')
  }
  // 2차 (FR-266, P2-R9): 빠진 평가 기준 항목(선택). 그 단계의 항목만
  const missing = [...new Set((Array.isArray(body.missingCriterionIds) ? body.missingCriterionIds : []).map(Number))]
  if (missing.length) {
    if (kind !== 'withheld') throw badRequest('빠진 평가 기준 항목은 서술 평가 보류 건에서만 고릅니다')
    const okIds = (await db.rows<{ criterion_id: number }>('SELECT criterion_id FROM rubric_criterion WHERE step_id=?', [q.step_id])).map((x) => x.criterion_id)
    if (missing.some((m) => !okIds.includes(m))) throw badRequest('이 단계에 등록된 평가 기준 항목만 고를 수 있습니다')
  }
  try {
    return await tx(async (c) => {
      const r = await c.exec('INSERT INTO expert_resolution (line_id, appeal_id, decision, score, basis_clause_id, reason, resolved_by) VALUES (?,?,?,?,?,?,?)',
        [kind === 'withheld' ? id : null, kind === 'appeal' ? id : null, decision, needScore ? Number(body.score) : null, needScore ? Number(body.clauseId) : null, reason, userId])
      // G7 해제는 확정 행 추가의 결과로만 일어난다 (원칙 II)
      if (kind === 'withheld') await clearGate(c, 'G7', id, userId)
      for (const m of missing) await c.exec('INSERT INTO resolution_missing_criterion (resolution_id, criterion_id) VALUES (?,?)', [r.insertId, m])
      return r.insertId
    })
  } catch (e) {
    if ((e as { errno?: number }).errno === 1062) {
      const again = await queueItem(kind, id)
      throw new HttpError(409, 'already_resolved', '다른 전문가가 먼저 확정했습니다. 기존 확정 결과는 바뀌지 않았습니다', undefined, { existing: again.resolved })
    }
    throw e
  }
}
grading.post('/grading-lines/:id/resolution', requirePermission('expert.queue'), async (req, res) => {
  res.status(201).json({ resolutionId: await resolve('withheld', Number(req.params.id), req.auth!.userId, req.auth!.expertJobs, req.body ?? {}) })
})
grading.post('/appeals/:id/resolution', requirePermission('expert.queue'), async (req, res) => {
  res.status(201).json({ resolutionId: await resolve('appeal', Number(req.params.id), req.auth!.userId, req.auth!.expertJobs, req.body ?? {}) })
})
