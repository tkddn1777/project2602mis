// M06 저작·게시 (US2, FR-020~026, T064~T067). 게시된 판은 불변이며 새 판으로만 고친다.
// 담당 직무(expert_job)의 시나리오만 수정·게시할 수 있다. 같은 직무 다른 전문가의 수정은 허용하고 이력을 남긴다.
// 쓰기 소유: step_field_explanation, step_recall_field, rubric_criterion, scenario, scenario_version, version_task, scenario_mission, scenario_step, step_choice, step_clause_link, exception_case, task_candidate, scenario_edit_log
import { Router, type Request } from 'express'
import { db, tx, type Db } from '../../platform/db.js'
import { badRequest, conflict, forbidden, notFound } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'
import { clearGate, gateBlock, raiseGate } from '../m13-evidence/gate.service.js'
import { loadVersion, type VersionOut } from './version.read.js'
import { copyCloneScreens } from '../m05-reference/clone-screen.service.js'

export const authoring = Router()
const JOBS = ['payroll', 'accounting', 'sales']
const TYPES = ['branch', 'form', 'narrative']

// 전문가는 담당 직무만, 그 밖의 열람 역할(HR·IT·관리자)은 전체 열람
function assertJob(req: Request, job: string, write = false) {
  const a = req.auth!
  if (a.activeRole === 'expert' && !a.expertJobs.includes(job)) throw forbidden('담당 직무가 아닌 시나리오입니다')
  if (write && a.activeRole !== 'expert') throw forbidden('시나리오 저작은 현업 전문가만 할 수 있습니다')
}
async function versionOr404(id: number, answers = false): Promise<VersionOut> {
  const v = await loadVersion(id, { answers, authoring: true })
  if (!v) throw notFound('시나리오 판을 찾을 수 없습니다')
  return v
}

authoring.get('/scenarios', requirePermission('scenario.read'), async (req, res) => {
  const a = req.auth!
  const jobs = a.activeRole === 'expert' ? a.expertJobs : JOBS
  if (!jobs.length) return res.json([])
  res.json(await db.rows(`SELECT v.version_id, v.scenario_id, v.code, v.title, v.job_family, v.version_no, v.display_status, v.selected_task_count,
      sv.revision, sv.created_at, sv.published_at, cb.display_name_masked AS created_by,
      (SELECT COUNT(*) FROM scenario_mission m JOIN scenario_step s ON s.mission_id=m.mission_id WHERE m.version_id=v.version_id) AS step_count,
      (SELECT COUNT(DISTINCT l.step_id) FROM scenario_mission m JOIN scenario_step s ON s.mission_id=m.mission_id JOIN step_clause_link l ON l.step_id=s.step_id WHERE m.version_id=v.version_id) AS linked_step_count,
      (SELECT COUNT(*) FROM practice_run r WHERE r.version_id=v.version_id) AS run_count
    FROM v_version_display v JOIN scenario_version sv ON sv.version_id=v.version_id JOIN v_user_public cb ON cb.user_id=sv.created_by
    WHERE v.job_family IN (?) ORDER BY v.job_family, v.code, v.version_no DESC`, [jobs]))
})

authoring.get('/task-candidates', requirePermission('scenario.read'), async (req, res) => {
  const job = String(req.query.job ?? '')
  res.json(await db.rows(`SELECT candidate_id, job_family, task_name FROM task_candidate ${job ? 'WHERE job_family=?' : ''} ORDER BY job_family, candidate_id`, job ? [job] : []))
})
authoring.post('/task-candidates', requirePermission('scenario.author'), async (req, res) => {
  const { jobFamily, taskName } = req.body ?? {}
  if (!JOBS.includes(jobFamily) || !String(taskName ?? '').trim()) throw badRequest('직무와 업무 이름이 필요합니다')
  assertJob(req, jobFamily, true)
  const r = await db.exec('INSERT INTO task_candidate (job_family, task_name) VALUES (?,?)', [jobFamily, String(taskName).trim()])
  res.status(201).json({ candidateId: r.insertId })
})


// 새 시나리오: 직무 템플릿으로 v1 초안 (같은 직무 최신 게시 판의 클론 화면을 템플릿으로 복사)
authoring.post('/scenarios', requirePermission('scenario.author'), async (req, res) => {
  const { code, title, jobFamily } = req.body ?? {}
  if (!JOBS.includes(jobFamily)) throw badRequest('직무를 고르세요')
  if (!/^[A-Z]{2,5}-\d{3}$/.test(code ?? '') || !String(title ?? '').trim()) throw badRequest('코드(예: PAY-003)와 시나리오명을 입력하세요')
  assertJob(req, jobFamily, true)
  const out = await tx(async (c) => {
    const s = (await c.exec('INSERT INTO scenario (code, title, job_family) VALUES (?,?,?)', [code, String(title).trim(), jobFamily])).insertId
    const v = (await c.exec("INSERT INTO scenario_version (scenario_id, version_no, status, created_by) VALUES (?,1,'draft',?)", [s, req.auth!.userId])).insertId
    await c.exec('INSERT INTO scenario_mission (version_id, mission_no) VALUES (?,1)', [v])
    const tpl = await c.one<{ version_id: number }>(`SELECT cv.version_id FROM v_current_version cv JOIN scenario sc ON sc.scenario_id=cv.scenario_id
      WHERE sc.job_family=? AND EXISTS (SELECT 1 FROM clone_screen x WHERE x.version_id=cv.version_id) ORDER BY cv.version_id DESC LIMIT 1`, [jobFamily])
    await copyCloneScreens(c, tpl?.version_id ?? null, v)
    await c.exec("INSERT INTO scenario_edit_log (version_id, action, revision, edited_by) VALUES (?, 'create', 0, ?)", [v, req.auth!.userId])
    return { scenarioId: s, versionId: v }
  })
  res.status(201).json(out)
})

// 새 판 초안: 초안이 있으면 그 초안을 돌려준다. 없으면 현재 게시 판의 내용을 복사한다
authoring.post('/scenarios/:id/versions', requirePermission('scenario.author'), async (req, res) => {
  const sid = Number(req.params.id)
  const s = await db.one<{ job_family: string }>('SELECT job_family FROM scenario WHERE scenario_id=?', [sid])
  if (!s) throw notFound()
  assertJob(req, s.job_family, true)
  const draft = await db.one<{ version_id: number }>("SELECT version_id FROM scenario_version WHERE scenario_id=? AND status='draft'", [sid])
  if (draft) return res.status(200).json({ versionId: draft.version_id, existing: true })
  const src = await db.one<{ version_id: number }>('SELECT version_id FROM scenario_version WHERE scenario_id=? ORDER BY version_no DESC LIMIT 1', [sid])
  const from = src ? await versionOr404(src.version_id, true) : null
  const vid = await tx(async (c) => {
    const no = (await c.num('SELECT COALESCE(MAX(version_no),0) FROM scenario_version WHERE scenario_id=?', [sid])) + 1
    const v = (await c.exec("INSERT INTO scenario_version (scenario_id, version_no, status, created_by) VALUES (?,?,'draft',?)", [sid, no, req.auth!.userId])).insertId
    // 클론 화면을 먼저 복사한다(입력 칸 해설이 화면 필드를 가리키므로, 2차 trg_sfe_bi)
    await copyCloneScreens(c, from?.version_id ?? null, v)
    if (from) await writeContent(c, v, toCompose(from))
    else await c.exec('INSERT INTO scenario_mission (version_id, mission_no) VALUES (?,1)', [v])
    await c.exec("INSERT INTO scenario_edit_log (version_id, action, revision, edited_by) VALUES (?, 'create', 0, ?)", [v, req.auth!.userId])
    return v
  })
  res.status(201).json({ versionId: vid, existing: false })
})

authoring.get('/scenario-versions/:id', requirePermission('scenario.read'), async (req, res) => {
  const a = req.auth!
  const v = await versionOr404(Number(req.params.id), a.activeRole === 'expert')
  assertJob(req, v.job_family)
  const history = await db.rows(`SELECT l.action, l.revision, l.edited_at, p.display_name_masked AS edited_by FROM scenario_edit_log l
    JOIN v_user_public p ON p.user_id=l.edited_by WHERE l.version_id=? ORDER BY l.log_id DESC LIMIT 30`, [v.version_id])
  const versions = await db.rows('SELECT version_id, version_no, display_status FROM v_version_display WHERE scenario_id=? ORDER BY version_no DESC', [v.scenario_id])
  res.json({ ...v, history, versions, editable: a.activeRole === 'expert' && v.status === 'draft' && a.expertJobs.includes(v.job_family) })
})

// ── 초안 저장 (T065) ─────────────────────────────────────────
interface ComposeStep { stepNo: number; candidateId: number; type: string; situationText?: string | null; cloneScreenKey?: string | null; modelAnswer?: string | null; rubricCriteria?: string | null; rubricMaxScore?: number | null; clauseIds: number[]
  choices?: { label: string; nextStepNo: number | null; isTerminal: boolean; explanationText?: string | null }[]
  // 2차 (FR-227·252·267)
  criterionSummary?: string | null; fieldExplanations?: { fieldKey: string; explanationText: string }[]
  recallFields?: { datasetFieldName: string; label: string }[]; rubricItems?: { label: string }[] }
interface Compose { taskCandidateIds: number[]; missions: { missionNo: number; targetRecordNo?: number | null; steps: ComposeStep[] }[]; exceptionCases: { missionNo: number | null; stepNo: number | null; description: string }[] }

function toCompose(v: VersionOut): Compose {
  return {
    taskCandidateIds: v.tasks.map((t) => t.candidate_id),
    missions: v.missions.map((m) => ({ missionNo: m.mission_no, targetRecordNo: m.target_record_no, steps: m.steps.map((s) => ({
      stepNo: s.step_no, candidateId: s.candidate_id, type: s.step_type, situationText: s.situation_text, cloneScreenKey: s.clone_screen_key,
      modelAnswer: s.model_answer ?? null, rubricCriteria: s.rubric_criteria, rubricMaxScore: s.rubric_max_score, clauseIds: s.clauses.map((c) => c.clause_id),
      choices: s.choices.map((c) => ({ label: c.label, nextStepNo: c.next_step_no, isTerminal: !!c.is_terminal, explanationText: c.explanation_text ?? null })),
      criterionSummary: s.criterion_summary ?? null,
      fieldExplanations: (s.field_explanations ?? []).map((f) => ({ fieldKey: f.field_key, explanationText: f.explanation_text })),
      recallFields: (s.recall_fields ?? []).map((f) => ({ datasetFieldName: f.dataset_field_name, label: f.label })),
      rubricItems: (s.rubric_items ?? []).map((r) => ({ label: r.label }))
    })) })),
    exceptionCases: v.exception_cases.map((e) => ({ missionNo: e.mission_no, stepNo: e.step_no, description: e.description }))
  }
}
function validateCompose(p: Compose) {
  if (!Array.isArray(p.missions) || !p.missions.length) throw badRequest('미션이 1개 이상 필요합니다')
  for (const m of p.missions) for (const s of m.steps ?? []) {
    if (!TYPES.includes(s.type)) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 유형은 분기·입력 폼·서술 중 하나입니다`)
    if (!s.candidateId) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 업무를 고르세요`)
    const hasC = !!String(s.rubricCriteria ?? '').trim(), hasS = s.rubricMaxScore != null && String(s.rubricMaxScore) !== ''
    if (hasC !== hasS) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: Rubric 은 기준과 배점을 함께 입력합니다`)
    if (hasS && !(Number(s.rubricMaxScore) > 0)) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 배점은 양수입니다`)
    if ((s.rubricItems ?? []).some((r) => String(r.label ?? '').trim()) && s.type !== 'narrative') throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 평가 기준 항목은 서술 단계에만 넣습니다`)
    const long = [s.criterionSummary, ...(s.choices ?? []).map((c) => c.explanationText), ...(s.fieldExplanations ?? []).map((f) => f.explanationText)].some((t) => String(t ?? '').length > 1000)
    if (long) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 기준 요약·해설은 1,000자 이내입니다`)
    if ((s.rubricItems ?? []).some((r) => String(r.label ?? '').length > 300)) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: 평가 기준 항목은 300자 이내입니다`)
  }
  for (const m of p.missions) if (m.targetRecordNo != null && String(m.targetRecordNo) !== '' && !(Number.isInteger(Number(m.targetRecordNo)) && Number(m.targetRecordNo) >= 1)) throw badRequest(`미션 ${m.missionNo}: 대상 레코드 번호는 1 이상의 정수입니다`)
}
// 2차 (P2-R3): 해설·기준 요약은 그 단계 연결 조문 번호를 포함해야 한다. 트리거가 한 번 더 막는다
async function assertExplanationsCite(c: Db, p: Compose) {
  const ids = [...new Set(p.missions.flatMap((m) => (m.steps ?? []).flatMap((s) => s.clauseIds ?? [])).map(Number))]
  const codes = new Map((ids.length ? await c.rows<{ clause_id: number; clause_code: string }>('SELECT clause_id, clause_code FROM sop_clause WHERE clause_id IN (?)', [ids]) : []).map((x) => [x.clause_id, x.clause_code]))
  for (const m of p.missions) for (const s of m.steps ?? []) {
    const mine = (s.clauseIds ?? []).map((i) => codes.get(Number(i))).filter(Boolean) as string[]
    const texts: [string, string | null | undefined][] = [['기준 요약', s.criterionSummary], ...(s.choices ?? []).map((ch) => [`선택지 '${ch.label}' 해설`, ch.explanationText] as [string, string | null | undefined]),
      ...(s.fieldExplanations ?? []).map((f) => [`입력 칸 '${f.fieldKey}' 해설`, f.explanationText] as [string, string | null | undefined])]
    for (const [what, t] of texts) {
      if (!String(t ?? '').trim()) continue
      if (!mine.some((code) => String(t).includes(code))) throw badRequest(`미션 ${m.missionNo} 단계 ${s.stepNo}: ${what}에 이 단계에 연결된 조문 번호(${mine.join(', ') || '연결 조문 없음'})를 적어야 합니다`)
    }
  }
}
async function writeContent(c: Db, vid: number, p: Compose) {
  const stepIds = (await c.rows<{ step_id: number }>('SELECT s.step_id FROM scenario_step s JOIN scenario_mission m ON m.mission_id=s.mission_id WHERE m.version_id=?', [vid])).map((x) => x.step_id)
  if (stepIds.length) {
    await c.exec('DELETE FROM step_field_explanation WHERE step_id IN (?)', [stepIds])
    await c.exec('DELETE FROM step_recall_field WHERE step_id IN (?)', [stepIds])
    await c.exec('DELETE FROM rubric_criterion WHERE step_id IN (?)', [stepIds])
    await c.exec('DELETE FROM step_choice WHERE step_id IN (?)', [stepIds])
    await c.exec('DELETE FROM step_clause_link WHERE step_id IN (?)', [stepIds])
  }
  await c.exec('DELETE FROM exception_case WHERE version_id=?', [vid])
  if (stepIds.length) await c.exec('DELETE FROM scenario_step WHERE step_id IN (?)', [stepIds])
  await c.exec('DELETE FROM scenario_mission WHERE version_id=?', [vid])
  await c.exec('DELETE FROM version_task WHERE version_id=?', [vid])
  const cand = new Set<number>([...(p.taskCandidateIds ?? []), ...p.missions.flatMap((m) => (m.steps ?? []).map((s) => Number(s.candidateId)))])
  const vt = new Map<number, number>()
  for (const id of cand) vt.set(id, (await c.exec('INSERT INTO version_task (version_id, candidate_id) VALUES (?,?)', [vid, id])).insertId)
  const idOf = new Map<string, number>()
  for (const m of p.missions) {
    const tgt = m.targetRecordNo != null && String(m.targetRecordNo) !== '' ? Number(m.targetRecordNo) : null
    const mid = (await c.exec('INSERT INTO scenario_mission (version_id, mission_no, target_record_no) VALUES (?,?,?)', [vid, m.missionNo, tgt])).insertId
    for (const s of m.steps ?? []) {
      const hasR = !!String(s.rubricCriteria ?? '').trim()
      const sid = (await c.exec(`INSERT INTO scenario_step (mission_id, step_no, version_task_id, step_type, situation_text, clone_screen_key, model_answer, rubric_criteria, rubric_max_score)
        VALUES (?,?,?,?,?,?,?,?,?)`, [mid, s.stepNo, vt.get(Number(s.candidateId)), s.type, s.situationText || null, s.cloneScreenKey || null, s.modelAnswer || null,
        hasR ? String(s.rubricCriteria).trim() : null, hasR ? Number(s.rubricMaxScore) : null])).insertId
      idOf.set(`${m.missionNo}:${s.stepNo}`, sid)
      for (const cl of new Set(s.clauseIds ?? [])) await c.exec('INSERT INTO step_clause_link (step_id, clause_id) VALUES (?,?)', [sid, cl])
      // 2차: 기준 요약은 조문 연결 뒤에(트리거 P1), 칸 해설·재표시·평가 기준 항목
      if (String(s.criterionSummary ?? '').trim()) await c.exec('UPDATE scenario_step SET criterion_summary=? WHERE step_id=?', [String(s.criterionSummary).trim(), sid])
      for (const f of s.fieldExplanations ?? []) if (String(f.explanationText ?? '').trim()) await c.exec('INSERT INTO step_field_explanation (step_id, field_key, explanation_text) VALUES (?,?,?)', [sid, f.fieldKey, String(f.explanationText).trim()])
      let n = 0
      for (const f of s.recallFields ?? []) if (String(f.datasetFieldName ?? '').trim() && String(f.label ?? '').trim()) await c.exec('INSERT INTO step_recall_field (step_id, sort_no, dataset_field_name, label) VALUES (?,?,?,?)', [sid, ++n, f.datasetFieldName.trim(), f.label.trim()])
      let k = 0
      for (const r of s.rubricItems ?? []) if (String(r.label ?? '').trim()) await c.exec('INSERT INTO rubric_criterion (step_id, item_no, label) VALUES (?,?,?)', [sid, ++k, r.label.trim()])
    }
  }
  for (const m of p.missions) for (const s of m.steps ?? []) {
    for (const ch of s.choices ?? []) {
      const next = ch.nextStepNo ? idOf.get(`${m.missionNo}:${ch.nextStepNo}`) ?? null : null
      const ex = String(ch.explanationText ?? '').trim() || null
      await c.exec('INSERT INTO step_choice (step_id, label, next_step_id, is_terminal, explanation_text) VALUES (?,?,?,?,?)', [idOf.get(`${m.missionNo}:${s.stepNo}`), ch.label, ch.isTerminal ? null : next, ch.isTerminal ? 1 : 0, ex])
    }
  }
  for (const e of p.exceptionCases ?? []) {
    if (!String(e.description ?? '').trim()) continue
    await c.exec('INSERT INTO exception_case (version_id, step_id, description) VALUES (?,?,?)', [vid, e.stepNo ? idOf.get(`${e.missionNo ?? 1}:${e.stepNo}`) ?? null : null, e.description])
  }
}

authoring.post('/scenario-versions/:id/compose', requirePermission('scenario.author'), async (req, res) => {
  const vid = Number(req.params.id)
  const v = await db.one<{ status: string; revision: number; job_family: string }>('SELECT v.status, v.revision, s.job_family FROM scenario_version v JOIN scenario s ON s.scenario_id=v.scenario_id WHERE v.version_id=?', [vid])
  if (!v) throw notFound()
  assertJob(req, v.job_family, true)
  if (v.status === 'published') throw conflict('게시된 판은 바꿀 수 없습니다. 새 판을 만드세요', { reason: 'published' })
  const p = req.body as Compose & { revision: number }
  if (Number(p.revision) !== v.revision) throw conflict('다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요 (입력 내용은 화면에 남아 있습니다)', { reason: 'revision', currentRevision: v.revision })
  validateCompose(p)
  const rev = await tx(async (c) => {
    const r = await c.exec('UPDATE scenario_version SET revision=revision+1 WHERE version_id=? AND revision=?', [vid, v.revision])
    if (!r.affectedRows) throw conflict('다른 사용자가 먼저 저장했습니다', { reason: 'revision' })
    await assertExplanationsCite(c, p)
    await writeContent(c, vid, p)
    await c.exec("INSERT INTO scenario_edit_log (version_id, action, revision, edited_by) VALUES (?, 'save', ?, ?)", [vid, v.revision + 1, req.auth!.userId])
    return v.revision + 1
  })
  res.json({ revision: rev, findings: await findings(vid) })
})

// ── 게시 점검 (T066): 차단·경고·안내를 위치와 함께 ──────────────
interface Finding { level: 'block' | 'warn' | 'info'; code: string; message: string; missionNo?: number; stepNo?: number }
export async function findings(vid: number): Promise<{ blocks: Finding[]; warnings: Finding[]; infos: Finding[]; canPublish: boolean }> {
  const v = await versionOr404(vid)
  const out: Finding[] = []
  const steps = v.missions.flatMap((m) => m.steps)
  if (!steps.length) out.push({ level: 'block', code: 'NO_STEPS', message: '단계가 없습니다' })
  for (const s of steps) {
    const at = { missionNo: s.mission_no, stepNo: s.step_no }
    if (!s.clauses.length) out.push({ level: 'block', code: 'G2', message: `미션 ${s.mission_no} 단계 ${s.step_no}: SOP 조문이 연결되지 않았습니다`, ...at })
    if (s.step_type === 'branch' && !s.choices.length) out.push({ level: 'block', code: 'NO_CHOICE', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 분기 선택지가 없습니다`, ...at })
    for (const c of s.choices) {
      if (!c.is_terminal && !c.next_step_id) out.push({ level: 'block', code: 'DANGLING', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 선택지 '${c.label}'의 다음 단계가 없습니다(끊긴 분기)`, ...at })
      if (c.next_step_no != null && c.next_step_no <= s.step_no) out.push({ level: 'block', code: 'BACKWARD', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 선택지 '${c.label}'가 앞 단계로 되돌아가 마지막 단계가 없습니다`, ...at })
    }
    // 2차 (P2-R3, FR-227): 해설·기준 요약의 조문 번호가 지금 연결 조문인가 / 해설 미등록 안내
    const codes = s.clauses.map((c) => c.clause_code)
    const cites = (t: string | null | undefined) => !t || codes.some((code) => t.includes(code))
    const bad = [s.criterion_summary, ...s.choices.map((c) => c.explanation_text), ...(s.field_explanations ?? []).map((f) => f.explanation_text)].filter((t) => !cites(t))
    if (bad.length) out.push({ level: 'block', code: 'EXPL_UNLINKED', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 기준 요약·해설에 적힌 조문이 이 단계에 연결되어 있지 않습니다`, ...at })
    const noExpl = s.step_type === 'branch' ? s.choices.some((c) => !c.explanation_text) : s.step_type === 'form' ? !(s.field_explanations ?? []).length : false
    if (noExpl) out.push({ level: 'info', code: 'NO_EXPLANATION', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 오답 해설이 없는 ${s.step_type === 'branch' ? '선택지' : '입력 칸'}는 AI가 만든 문장(근거 검증 통과 시)으로 안내합니다`, ...at })
    if (s.rubric_criteria == null) out.push({ level: 'warn', code: 'G6', message: `미션 ${s.mission_no} 단계 ${s.step_no}: Rubric 이 없어 이 미션은 채점되지 않습니다(미채점 G6)`, ...at })
    if (s.step_type === 'form' && !v.clone_screens.some((c) => c.screen_key === s.clone_screen_key)) out.push({ level: 'warn', code: 'NO_SCREEN', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 입력 폼에 연결된 클론 화면 정의가 없습니다`, ...at })
    if (s.step_type !== 'narrative' && !s.model_answer && s.rubric_criteria) out.push({ level: 'warn', code: 'NO_ANSWER', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 모범 답안이 없어 채점 시 0점 처리됩니다`, ...at })
  }
  for (const m of v.missions) if (m.steps.some((s) => s.step_type === 'form') && m.target_record_no == null)
    out.push({ level: 'warn', code: 'NO_TARGET', message: `미션 ${m.mission_no}: 대상 레코드가 지정되지 않아 입력 폼 단계에서 레코드를 자동 선택하지 않습니다`, missionNo: m.mission_no })
  if (steps.length && steps.every((s) => s.step_type === 'narrative')) out.push({ level: 'block', code: 'NARRATIVE_ONLY', message: '서술 단계만으로는 게시할 수 없습니다' })
  if (v.tasks.length > 5) out.push({ level: 'warn', code: 'TASKS_GT5', message: `선택한 업무가 ${v.tasks.length}건입니다(권장 3~5건)` })
  if (v.tasks.length < 3) out.push({ level: 'info', code: 'TASKS_LT3', message: `선택한 업무가 ${v.tasks.length}건입니다. 3~5건을 권장합니다` })
  const blocks = out.filter((f) => f.level === 'block')
  return { blocks, warnings: out.filter((f) => f.level === 'warn'), infos: out.filter((f) => f.level === 'info'), canPublish: !blocks.length && v.status === 'draft' }
}
// versionOr404 는 answers 없이 읽으므로 모범 답안 점검은 별도 조회로 보강한다
async function findingsWithAnswers(vid: number) {
  const f = await findings(vid)
  const noAns = await db.rows<{ mission_no: number; step_no: number }>(`SELECT m.mission_no, s.step_no FROM scenario_step s JOIN scenario_mission m ON m.mission_id=s.mission_id
    WHERE m.version_id=? AND s.step_type<>'narrative' AND s.rubric_criteria IS NOT NULL AND (s.model_answer IS NULL OR s.model_answer='')`, [vid])
  f.warnings = f.warnings.filter((w) => w.code !== 'NO_ANSWER').concat(noAns.map((s) => ({ level: 'warn' as const, code: 'NO_ANSWER', message: `미션 ${s.mission_no} 단계 ${s.step_no}: 모범 답안이 없어 채점 시 0점 처리됩니다`, missionNo: s.mission_no, stepNo: s.step_no })))
  return f
}
authoring.get('/scenario-versions/:id/findings', requirePermission('scenario.read'), async (req, res) => {
  const v = await versionOr404(Number(req.params.id))
  assertJob(req, v.job_family)
  res.json(await findingsWithAnswers(v.version_id))
})

// ── 게시 (H2, T067): G2·구조 차단을 서비스에서 강제하고 트리거가 한 번 더 막는다 ──
authoring.post('/scenario-versions/:id/approve', requirePermission('scenario.author'), async (req, res) => {
  const vid = Number(req.params.id)
  const v = await versionOr404(vid)
  assertJob(req, v.job_family, true)
  if (v.status === 'published') throw conflict('이미 게시된 판입니다. 게시는 취소할 수 없습니다')
  if (req.body?.confirm !== true) throw badRequest('게시하면 되돌릴 수 없습니다. 확인(confirm: true)이 필요합니다')
  const f = await findingsWithAnswers(vid)
  const g2 = f.blocks.filter((b) => b.code === 'G2')
  if (g2.length) {
    const detail = g2.map((b) => `미션 ${b.missionNo} 단계 ${b.stepNo}`).join(', ')
    await raiseGate(db, 'G2', vid, detail)
    throw await gateBlock('G2', `조문 미연결: ${detail}`, { findings: f })
  }
  if (f.blocks.length) throw conflict('구조 점검에서 차단 항목이 있어 게시할 수 없습니다', { findings: f })
  await tx(async (c) => {
    await c.exec("UPDATE scenario_version SET status='published', published_by=?, published_at=NOW() WHERE version_id=?", [req.auth!.userId, vid])
    await clearGate(c, 'G2', vid, req.auth!.userId)
    await c.exec("INSERT INTO scenario_edit_log (version_id, action, revision, edited_by) VALUES (?, 'publish', ?, ?)", [vid, v.revision, req.auth!.userId])
  })
  res.json({ ok: true, versionId: vid, warnings: f.warnings })
})
