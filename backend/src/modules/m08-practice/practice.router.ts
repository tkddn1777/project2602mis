// M08 모의 실습 (US1, FR-045~050, T079, T081, T082).
// - 실습은 시작 시 현재 게시 판과 탑재 데이터셋에 고정된다. 새 판이 게시돼도 진행 중 실습은 시작한 판으로 이어 한다.
// - 시나리오당 진행 중 실습은 1개. '새로 시작'은 기존 건을 aborted 로 기록한 뒤에만 (삭제 없음).
// - 모든 제출 시도와 위반을 보존하고 G4 를 서버에서 강제한다. 단계 제출 후에만 다음 단계, 종단까지 제출 후에만 최종 제출.
// 쓰기 소유: practice_run, step_attempt, step_input_value, validation_error, sandbox_error
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { badRequest, conflict, forbidden, HttpError, notFound } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'
import type { LlmMode } from '../../adapters/llm/index.js'
import { loadVersion, nextStepId, type VersionOut } from '../m06-authoring/version.read.js'
import { clearGate, gateBlock, raiseGate } from '../m13-evidence/gate.service.js'
import { compose, turnsOfAttempt, turnView } from '../m09-feedback/feedback.service.js'
import { assertNoSensitive } from '../m14-llm-gateway/sensitive-check.js'
import { gradeRun, gradingView, pathAttempts } from '../m10-grading/grading.service.js'
import { validateAll, type FieldDef } from './validation.service.js'

export const practice = Router()
const llmMode = (b: { llmMode?: string } | undefined): LlmMode | undefined =>
  config.testLlm && ['match', 'mismatch', 'delay', 'fail'].includes(String(b?.llmMode)) ? (b!.llmMode as LlmMode) : undefined

interface RunRow { run_id: number; trainee_id: number; version_id: number; scenario_id: number; dataset_id: number; assignment_id: number | null; retry_of: number | null; started_at: string; ended_at: string | null; end_kind: string | null }
async function ownRun(runId: number, userId: number): Promise<RunRow> {
  const r = await db.one<RunRow>('SELECT run_id, trainee_id, version_id, scenario_id, dataset_id, assignment_id, retry_of, started_at, ended_at, end_kind FROM practice_run WHERE run_id=?', [runId])
  if (!r || r.trainee_id !== userId) throw notFound('실습을 찾을 수 없습니다') // 타인 이력은 존재도 알리지 않는다
  return r
}

// 경로 계산: 단계별 최신 정상 제출을 따라가며 현재 단계와 종단 도달 여부를 낸다
async function progress(run: RunRow, v: VersionOut) {
  const att = await pathAttempts(run.run_id)
  const path: number[] = []
  let cur: number | null = v.missions[0]?.steps[0]?.step_id ?? null
  while (cur && att.has(cur) && !path.includes(cur)) { path.push(cur); cur = nextStepId(v, cur, att.get(cur)!.choice_id) }
  return { path, currentStepId: cur && !path.includes(cur) ? cur : null, complete: !cur, attempts: att }
}

// 배정 시나리오와 현재 게시 판, 실습 이력. 진행 중 실습이 이전 판이면 newerVersionAvailable
practice.get('/runs', requirePermission('practice.run'), async (req, res) => {
  const uid = req.auth!.userId
  const me = await db.one<{ job_family: string | null }>('SELECT job_family FROM app_user WHERE user_id=?', [uid])
  const assigned = await db.rows<{ scenario_id: number; assignment_id: number; curriculum: string }>(`SELECT DISTINCT v.scenario_id, sa.assignment_id, c.name AS curriculum
    FROM session_assignment sa JOIN training_session ts ON ts.training_session_id=sa.training_session_id JOIN curriculum c ON c.curriculum_id=ts.curriculum_id
    JOIN curriculum_item ci ON ci.curriculum_id=c.curriculum_id JOIN scenario_version v ON v.version_id=ci.version_id WHERE sa.trainee_id=?`, [uid])
  const scen = await db.rows<{ scenario_id: number; code: string; title: string; job_family: string; current_version_id: number; current_version_no: number }>(`SELECT s.scenario_id, s.code, s.title, s.job_family, cv.version_id AS current_version_id, cv.version_no AS current_version_no
    FROM scenario s JOIN v_current_version cv ON cv.scenario_id=s.scenario_id ORDER BY s.code`)
  const runs = await db.rows<RunRow & { version_no: number; code: string; title: string; display_status: string }>(`SELECT r.*, v.version_no, s.code, s.title, d.display_status,
      (SELECT COUNT(*) FROM step_attempt a WHERE a.run_id=r.run_id) AS attempts,
      (SELECT GROUP_CONCAT(g.grading_id) FROM mission_grading g WHERE g.run_id=r.run_id) AS grading_ids
    FROM practice_run r JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario s ON s.scenario_id=r.scenario_id
    JOIN v_run_display d ON d.run_id=r.run_id WHERE r.trainee_id=? ORDER BY r.run_id DESC`, [uid])
  const items = scen.filter((s) => assigned.some((a) => a.scenario_id === s.scenario_id) || s.job_family === me?.job_family).map((s) => {
    const a = assigned.find((x) => x.scenario_id === s.scenario_id)
    const active = runs.find((r) => r.scenario_id === s.scenario_id && !r.ended_at)
    return {
      ...s, assigned: !!a, assignment_id: a?.assignment_id ?? null, curriculum: a?.curriculum ?? null,
      active_run: active ? { run_id: active.run_id, version_no: active.version_no, started_at: active.started_at, newerVersionAvailable: active.version_id !== s.current_version_id } : null,
      run_count: runs.filter((r) => r.scenario_id === s.scenario_id).length
    }
  })
  const dataset = await db.one('SELECT dataset_id FROM loaded_dataset ORDER BY dataset_id DESC LIMIT 1')
  res.json({ scenarios: items, history: runs, datasetAvailable: !!dataset })
})

// 실습 시작. 진행 중 실습이 있으면 409(이어하기 안내), startFresh 면 같은 트랜잭션에서 기존 건을 aborted 로 기록한 뒤 시작
practice.post('/runs', requirePermission('practice.run'), async (req, res) => {
  const uid = req.auth!.userId
  const sid = Number(req.body?.scenarioId)
  const cv = await db.one<{ version_id: number; version_no: number }>('SELECT version_id, version_no FROM v_current_version WHERE scenario_id=?', [sid])
  if (!cv) throw conflict('게시된 판이 없는 시나리오입니다')
  const ds = await db.one<{ dataset_id: number }>('SELECT dataset_id FROM loaded_dataset ORDER BY dataset_id DESC LIMIT 1')
  if (!ds) throw conflict('탑재된 실습 데이터가 없어 실습을 시작할 수 없습니다. IT 담당자의 비식별 탑재가 끝나야 합니다', { reason: 'no_dataset' })
  const active = await db.one<{ run_id: number }>('SELECT run_id FROM practice_run WHERE trainee_id=? AND scenario_id=? AND ended_at IS NULL', [uid, sid])
  if (active && req.body?.startFresh !== true) {
    throw new HttpError(409, 'run_in_progress', '진행 중인 실습이 있습니다. 이어서 하거나, 새로 시작하면 기존 실습은 중단으로 기록됩니다', undefined, { runId: active.run_id })
  }
  let retryOf: number | null = null
  if (req.body?.retryOf) {
    const prev = await ownRun(Number(req.body.retryOf), uid)
    if (prev.scenario_id !== sid || !prev.ended_at) throw badRequest('재실습은 같은 시나리오의 종료된 실습에서만 시작합니다')
    retryOf = prev.run_id
  }
  const asg = await db.one<{ assignment_id: number }>(`SELECT sa.assignment_id FROM session_assignment sa JOIN training_session ts ON ts.training_session_id=sa.training_session_id
    JOIN curriculum_item ci ON ci.curriculum_id=ts.curriculum_id JOIN scenario_version v ON v.version_id=ci.version_id WHERE sa.trainee_id=? AND v.scenario_id=? LIMIT 1`, [uid, sid])
  const runId = await tx(async (c) => {
    if (active) await c.exec("UPDATE practice_run SET ended_at=NOW(), end_kind='aborted' WHERE run_id=?", [active.run_id])
    return (await c.exec('INSERT INTO practice_run (trainee_id, version_id, dataset_id, assignment_id, retry_of) VALUES (?,?,?,?,?)', [uid, cv.version_id, ds.dataset_id, asg?.assignment_id ?? null, retryOf])).insertId
  })
  res.status(201).json({ runId, versionNo: cv.version_no, abortedRunId: active?.run_id ?? null })
})

// 실습 상태와 이어 하기 위치 (S4)
practice.get('/runs/:id', requirePermission('practice.run'), async (req, res) => {
  const run = await ownRun(Number(req.params.id), req.auth!.userId)
  const v = (await loadVersion(run.version_id))!
  const p = await progress(run, v)
  const cur = await db.one<{ version_id: number; version_no: number }>('SELECT version_id, version_no FROM v_current_version WHERE scenario_id=?', [run.scenario_id])
  const ds = await db.rows<{ record_no: number; field_name: string; transformed_value: string }>('SELECT record_no, field_name, transformed_value FROM v_loaded_value WHERE dataset_id=? AND record_no<=10 ORDER BY record_no', [run.dataset_id])
  const recs = new Map<number, Record<string, string>>()
  for (const x of ds) { const r = recs.get(x.record_no) ?? { record_no: String(x.record_no) }; r[x.field_name] = x.transformed_value; recs.set(x.record_no, r) }
  const msgs = Object.fromEntries((await db.rows<{ error_code: string; message_text: string }>('SELECT error_code, message_text FROM clone_error_message')).map((m) => [m.error_code, m.message_text]))
  // 단계별 최근 시도(위반 포함)와 피드백
  const attempts = await db.rows<{ attempt_id: number; step_id: number; choice_id: number | null; submitted_at: string }>('SELECT attempt_id, step_id, choice_id, submitted_at FROM step_attempt WHERE run_id=? ORDER BY attempt_id', [run.run_id])
  const steps: Record<number, unknown> = {}
  for (const s of v.missions.flatMap((m) => m.steps)) {
    const mine = attempts.filter((a) => a.step_id === s.step_id)
    const last = mine[mine.length - 1]
    if (!last) continue
    const inputs = await db.rows<{ field_key: string; input_value: string | null }>('SELECT field_key, input_value FROM step_input_value WHERE attempt_id=?', [last.attempt_id])
    const errs = await db.rows<{ field_key: string; error_code: string }>('SELECT field_key, error_code FROM validation_error WHERE attempt_id=?', [last.attempt_id])
    const okAttempt = p.attempts.get(s.step_id)
    steps[s.step_id] = {
      attempt_count: mine.length, last_attempt_id: last.attempt_id, choice_id: last.choice_id,
      inputs: Object.fromEntries(inputs.map((i) => [i.field_key, i.input_value ?? ''])),
      errors: errs.map((e) => ({ ...e, message: msgs[e.error_code] ?? e.error_code })),
      feedback: okAttempt ? await turnsOfAttempt(okAttempt.attempt_id) : []
    }
  }
  const gradings = await db.rows<{ grading_id: number }>('SELECT grading_id FROM mission_grading WHERE run_id=? ORDER BY grading_id', [run.run_id])
  res.json({
    run: { ...run, version_no: v.version_no, current_version_no: cur?.version_no ?? null, newerVersionAvailable: !!cur && cur.version_id !== run.version_id },
    version: v, dataset: [...recs.values()], progress: { path: p.path, currentStepId: p.currentStepId, complete: p.complete }, steps,
    gradings: await Promise.all(gradings.map((g) => gradingView(g.grading_id))), errorMessages: msgs, testLlm: config.testLlm
  })
})

// 단계 제출 (T081). 위반이 있으면 시도와 위반을 보존하고 G4 로 거부한다. 통과하면 분석을 요청한다 (FR-051)
practice.post('/runs/:id/attempts', requirePermission('practice.run'), async (req, res) => {
  const run = await ownRun(Number(req.params.id), req.auth!.userId)
  if (run.ended_at) throw conflict('종료된 실습에는 제출할 수 없습니다')
  const v = (await loadVersion(run.version_id))!
  const p = await progress(run, v)
  const stepId = Number(req.body?.stepId)
  const step = v.missions.flatMap((m) => m.steps).find((s) => s.step_id === stepId)
  if (!step) throw badRequest('이 판에 없는 단계입니다')
  if (!p.path.includes(stepId) && p.currentStepId !== stepId) throw conflict('이전 단계를 먼저 제출해야 이 단계로 이동할 수 있습니다')
  const values: Record<string, string> = Object.fromEntries(Object.entries(req.body?.values ?? {}).map(([k, x]) => [k, String(x ?? '')]))
  let choiceId: number | null = null
  let fields: FieldDef[] = []
  if (step.step_type === 'branch') {
    choiceId = Number(req.body?.choiceId) || null
    if (!choiceId || !step.choices.some((c) => c.choice_id === choiceId)) throw badRequest('분기 단계는 선택지를 골라야 제출할 수 있습니다')
  } else if (step.step_type === 'form') {
    fields = (v.clone_screens.find((c) => c.screen_key === step.clone_screen_key)?.fields ?? []).filter((f) => f.field_type !== 'readonly')
  } else {
    fields = [{ field_key: 'answer', label: '서술 답안', field_type: 'textarea', rule: JSON.stringify({ required: true, maxLength: 2000 }), error_code: null }]
    assertNoSensitive(values.answer) // 민감 패턴이 있으면 저장·전송 없이 422 (FR-055)
  }
  const keep = Object.fromEntries(fields.map((f) => [f.field_key, values[f.field_key] ?? '']))
  const violations = validateAll(fields, keep)
  const attemptId = await tx(async (c) => {
    const a = (await c.exec('INSERT INTO step_attempt (run_id, step_id, choice_id) VALUES (?,?,?)', [run.run_id, stepId, choiceId])).insertId
    for (const [k, x] of Object.entries(keep)) await c.exec('INSERT INTO step_input_value (attempt_id, field_key, input_value) VALUES (?,?,?)', [a, k, x])
    for (const e of violations) await c.exec('INSERT INTO validation_error (attempt_id, field_key, error_code) VALUES (?,?,?)', [a, e.field_key, e.error_code])
    if (violations.length) await raiseGate(c, 'G4', a, violations.map((e) => `${e.label}(${e.error_code})`).join(', '))
    else {
      // 재입력으로 통과: 같은 단계의 이전 위반 시도의 G4 를 해소 결과로 닫는다 (해제 유형 A)
      const prev = await c.rows<{ attempt_id: number }>('SELECT attempt_id FROM step_attempt WHERE run_id=? AND step_id=? AND attempt_id<>?', [run.run_id, stepId, a])
      for (const x of prev) await clearGate(c, 'G4', x.attempt_id, req.auth!.userId)
    }
    return a
  })
  if (violations.length) {
    const msgs = Object.fromEntries((await db.rows<{ error_code: string; message_text: string }>('SELECT error_code, message_text FROM clone_error_message')).map((m) => [m.error_code, m.message_text]))
    throw await gateBlock('G4', violations.map((e) => `${e.label}: ${msgs[e.error_code] ?? e.error_code}`).join(' / '),
      { attemptId, violations: violations.map((e) => ({ ...e, message: msgs[e.error_code] ?? e.error_code })) })
  }
  const feedback = await compose({ attemptId, userId: req.auth!.userId, kind: 'submission', llmMode: llmMode(req.body) })
  const after = await progress(run, v)
  res.status(201).json({ attemptId, feedback, progress: { path: after.path, currentStepId: after.currentStepId, complete: after.complete } })
})

// 추가 질문·재분석 (FR-053, A2)
practice.post('/feedback/compose', requirePermission('practice.run'), async (req, res) => {
  const kind = req.body?.kind === 'question' ? 'question' : 'reanalysis'
  res.status(201).json(await compose({ attemptId: Number(req.body?.attemptId), userId: req.auth!.userId, kind, question: req.body?.question, llmMode: llmMode(req.body) }))
})
practice.get('/feedback/:id', requirePermission('practice.run'), async (req, res) => {
  const owner = await db.num('SELECT r.trainee_id FROM feedback_turn t JOIN step_attempt a ON a.attempt_id=t.attempt_id JOIN practice_run r ON r.run_id=a.run_id WHERE t.turn_id=?', [Number(req.params.id)])
  if (owner !== req.auth!.userId) throw notFound()
  res.json(await turnView(Number(req.params.id)))
})

// 최종 제출: 종단까지 제출한 뒤에만. 종료 후 미션별 채점 (FR-048, FR-056)
practice.post('/runs/:id/end', requirePermission('practice.run'), async (req, res) => {
  const run = await ownRun(Number(req.params.id), req.auth!.userId)
  if (run.ended_at) throw conflict('이미 종료된 실습입니다')
  const v = (await loadVersion(run.version_id))!
  const p = await progress(run, v)
  if (!p.complete) throw conflict('종단까지 모든 단계를 제출해야 최종 제출할 수 있습니다')
  const r = await db.exec("UPDATE practice_run SET ended_at=NOW(), end_kind='finish' WHERE run_id=? AND ended_at IS NULL", [run.run_id])
  if (!r.affectedRows) throw conflict('이미 종료된 실습입니다')
  const ids = await gradeRun(run.run_id, { llmMode: llmMode(req.body), path: p.path })
  res.json({ ok: true, gradingIds: ids })
})

practice.post('/runs/:id/abort', requirePermission('practice.run'), async (req, res) => {
  const run = await ownRun(Number(req.params.id), req.auth!.userId)
  if (run.ended_at) throw conflict('이미 종료된 실습입니다')
  await db.exec("UPDATE practice_run SET ended_at=NOW(), end_kind='aborted' WHERE run_id=?", [run.run_id])
  res.json({ ok: true, note: '중단으로 기록했습니다. 중단된 실습은 이수·수료 판정 대상이 아니며 이력으로만 남습니다' })
})

// 화면 오류: 기록 번호 발급과 직전 제출 단계 상태 (FR-050)
practice.post('/runs/:id/sandbox-errors', requirePermission('practice.run'), async (req, res) => {
  const run = await ownRun(Number(req.params.id), req.auth!.userId)
  const last = await db.one<{ attempt_id: number }>('SELECT attempt_id FROM step_attempt WHERE run_id=? ORDER BY attempt_id DESC LIMIT 1', [run.run_id])
  const d = new Date()
  const ref = `SBX-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${run.run_id}-${(await db.num('SELECT COUNT(*) FROM sandbox_error')) + 1}`
  await db.exec('INSERT INTO sandbox_error (error_ref_no, run_id, last_attempt_id) VALUES (?,?,?)', [ref, run.run_id, last?.attempt_id ?? null])
  res.status(201).json({ errorRefNo: ref, restoreAttemptId: last?.attempt_id ?? null })
})

// 신입사원 본인 실습만 (타인 이력은 403) — 다른 역할의 실습 열람 수단은 두지 않는다 (FR-067)
practice.get('/users/:id/runs', requirePermission('practice.run'), async (req, res) => {
  if (Number(req.params.id) !== req.auth!.userId) throw forbidden('본인의 실습 이력만 볼 수 있습니다')
  res.redirect(307, '/api/v1/runs')
})
