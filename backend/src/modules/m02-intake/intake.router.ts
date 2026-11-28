// M02 반입·변환 (US3, FR-010~015, T052). 원본 값은 저장하지 않는다 (원칙 III).
// 쓰기 소유: intake_batch, intake_source, intake_field, transform_run, masked_value
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { intakeImportEnabled, config } from '../../platform/config.js'
import { badRequest, conflict, notFound } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'
import { classifyField, SENSITIVITY_LABEL } from './sensitive-detector.js'
import { transformValue, type Treatment } from './transform-engine.js'
import { gateInfo } from '../m13-evidence/gate.service.js'

export const intake = Router()
const SOURCE_KINDS = ['work_history', 'error_log', 'faq_log']
const TREATMENTS: Treatment[] = ['mask', 'synthetic']

async function batchOr404(id: number) {
  const b = await db.one<{ batch_id: number; batch_code: string; intake_mode: string; intake_status: string }>(
    'SELECT b.batch_id, b.batch_code, b.intake_mode, s.intake_status FROM intake_batch b JOIN v_intake_status s ON s.batch_id=b.batch_id WHERE b.batch_id=?', [id])
  if (!b) throw notFound('반입 건을 찾을 수 없습니다')
  return b
}
const assertEditable = (status: string) => { if (status === 'loaded') throw conflict('탑재가 승인된 반입 건은 읽기 전용입니다') }

intake.get('/intake-batches', requirePermission('intake.read'), async (_req, res) => {
  res.json(await db.rows(`SELECT b.batch_id, b.batch_code, b.intake_mode, s.intake_status, b.created_at,
      (SELECT GROUP_CONCAT(src.source_kind) FROM intake_source src WHERE src.batch_id=b.batch_id) AS sources,
      (SELECT COUNT(*) FROM intake_field f WHERE f.batch_id=b.batch_id) AS field_count,
      (SELECT COUNT(*) FROM transform_run t WHERE t.batch_id=b.batch_id) AS run_count,
      (SELECT d.dataset_id FROM loaded_dataset d WHERE d.batch_id=b.batch_id) AS dataset_id
    FROM intake_batch b JOIN v_intake_status s ON s.batch_id=b.batch_id ORDER BY b.batch_id DESC`))
})

// 반입 건 생성: 원천 반입(source) 또는 전량 합성(synthetic_all). 전량 합성은 처리 방식 단계를 건너뛴다
intake.post('/intake-batches', requirePermission('intake.operate'), async (req, res) => {
  const { mode, sourceKind, fields } = req.body ?? {}
  if (mode !== 'source' && mode !== 'synthetic_all') throw badRequest('반입 방식은 원천 반입 또는 전량 합성입니다')
  if (mode === 'source' && !intakeImportEnabled()) {
    throw conflict('원본 파일 크기 상한이 설정되지 않아 원천 반입 기능이 꺼져 있습니다. 전량 합성으로 반입하거나 IT 운영 설정을 확인하세요.', { feature: 'intake_import_disabled' })
  }
  if (mode === 'source' && !SOURCE_KINDS.includes(sourceKind)) throw badRequest('원천 종류(업무 처리 이력·에러 로그·FAQ 로그)를 고르세요')
  const defs: { name: string; kind: string }[] = Array.isArray(fields) ? fields : []
  if (mode === 'synthetic_all' && (!defs.length || defs.some((f) => !/^[a-z][a-z0-9_]{0,99}$/.test(f.name ?? '')))) throw badRequest('합성할 항목 이름(영문 소문자·숫자·_)을 1개 이상 입력하세요')
  const id = await tx(async (c) => {
    const n = await c.num('SELECT COUNT(*) FROM intake_batch')
    const code = `IB-${new Date().getFullYear()}-${String(n + 1).padStart(3, '0')}`
    const b = (await c.exec('INSERT INTO intake_batch (batch_code, intake_mode, requested_by) VALUES (?,?,?)', [code, mode, req.auth!.userId])).insertId
    await c.exec('INSERT INTO intake_source (batch_id, source_kind) VALUES (?,?)', [b, mode === 'synthetic_all' ? 'synthetic' : sourceKind])
    for (const f of defs) await c.exec('INSERT INTO intake_field (batch_id, field_name, sensitivity_kind, treatment) VALUES (?,?,?,?)', [b, f.name, SENSITIVITY_LABEL[f.kind] ? f.kind : 'general', 'synthetic'])
    return b
  })
  res.status(201).json({ batchId: id })
})

intake.get('/intake-batches/:id', requirePermission('intake.read'), async (req, res) => {
  const b = await batchOr404(Number(req.params.id))
  const id = b.batch_id
  const sources = await db.rows('SELECT source_id, source_kind FROM intake_source WHERE batch_id=?', [id])
  const fields = await db.rows<{ sensitivity_kind: string }>('SELECT field_id, field_name, sensitivity_kind, treatment FROM intake_field WHERE batch_id=? ORDER BY field_id', [id])
  const runs = await db.rows(`SELECT r.run_id, r.run_no, r.executed_at, p.display_name_masked AS executed_by,
      (SELECT COUNT(DISTINCT v.record_no) FROM masked_value v WHERE v.run_id=r.run_id) AS records,
      (SELECT GROUP_CONCAT(c.result) FROM residual_check c WHERE c.run_id=r.run_id) AS residual
    FROM transform_run r JOIN v_user_public p ON p.user_id=r.executed_by WHERE r.batch_id=? ORDER BY r.run_no DESC`, [id])
  const reviews = await db.rows(`SELECT i.review_id, i.result, i.doc_no, i.reviewed_at, p.display_name_masked AS recorded_by
    FROM infosec_review i JOIN v_user_public p ON p.user_id=i.recorded_by WHERE i.batch_id=? ORDER BY i.review_id DESC`, [id])
  const dataset = await db.one('SELECT dataset_id, run_id, loaded_at FROM loaded_dataset WHERE batch_id=?', [id])
  const gates = await db.rows<{ event_id: number; gate_code: 'G0' | 'G1'; detail: string; raised_at: string; cleared_at: string | null }>(
    `SELECT e.event_id, e.gate_code, e.detail, e.raised_at, e.cleared_at FROM gate_event e
     WHERE (e.gate_code='G1' AND e.subject_id=?) OR (e.gate_code='G0' AND e.subject_id IN (SELECT run_id FROM transform_run WHERE batch_id=?)) ORDER BY e.event_id DESC`, [id, id])
  const open = gates.filter((g) => !g.cleared_at)
  const blocks = await Promise.all(open.map(async (g) => ({
    ...(await gateInfo(g.gate_code, g.detail, { event_id: g.event_id })),
    requested: !!(await db.one('SELECT 1 FROM work_request WHERE event_id=?', [g.event_id]))
  })))
  res.json({
    ...b, sources, fields: fields.map((f) => ({ ...f, sensitivity_label: SENSITIVITY_LABEL[f.sensitivity_kind] ?? f.sensitivity_kind })),
    runs, reviews, dataset: dataset ?? null, gateHistory: gates, blocks,
    importEnabled: intakeImportEnabled(), maxFileBytes: config.intakeMaxFileBytes
  })
})

// 원천 첨부와 민감 항목 식별. 값은 저장하지 않고 항목명과 민감 구분만 남긴다 (FR-011)
intake.post('/intake-batches/:id/import', requirePermission('intake.operate'), async (req, res) => {
  if (!intakeImportEnabled()) throw conflict('원본 파일 크기 상한이 설정되지 않아 원천 반입 기능이 꺼져 있습니다.', { feature: 'intake_import_disabled' })
  const b = await batchOr404(Number(req.params.id)); assertEditable(b.intake_status)
  const records: Record<string, string>[] = Array.isArray(req.body?.records) ? req.body.records : []
  if (!records.length) throw badRequest('원천 레코드가 없습니다')
  if (JSON.stringify(records).length > config.intakeMaxFileBytes!) throw badRequest('원본 파일 크기 상한을 넘었습니다')
  const names = [...new Set(records.flatMap((r) => Object.keys(r)))]
  await tx(async (c) => {
    for (const n of names) {
      const kind = classifyField(n, records.map((r) => String(r[n] ?? '')))
      await c.exec('INSERT INTO intake_field (batch_id, field_name, sensitivity_kind, treatment) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE sensitivity_kind=VALUES(sensitivity_kind)',
        [b.batch_id, n, kind, kind === 'general' || kind === 'amount' || kind === 'date' ? 'synthetic' : 'mask'])
    }
  })
  res.json({ fields: names.length, records: records.length, note: '원본 값은 저장하지 않았습니다. 변환 실행 시 원천을 다시 첨부하세요.' })
})

// 처리 방식 선택: mask·synthetic 둘뿐. 민감 구분별 일괄 선택 가능
intake.patch('/intake-batches/:id/fields', requirePermission('intake.operate'), async (req, res) => {
  const b = await batchOr404(Number(req.params.id)); assertEditable(b.intake_status)
  const list: { fieldId: number; treatment: Treatment }[] = Array.isArray(req.body?.fields) ? req.body.fields : []
  const byKind: Record<string, Treatment> = req.body?.bySensitivity ?? {}
  for (const t of [...list.map((f) => f.treatment), ...Object.values(byKind)]) if (!TREATMENTS.includes(t)) throw badRequest('처리 방식은 마스킹 또는 합성만 고를 수 있습니다')
  await tx(async (c) => {
    for (const f of list) await c.exec('UPDATE intake_field SET treatment=? WHERE field_id=? AND batch_id=?', [f.treatment, f.fieldId, b.batch_id])
    for (const [k, t] of Object.entries(byKind)) await c.exec('UPDATE intake_field SET treatment=? WHERE sensitivity_kind=? AND batch_id=?', [t, k, b.batch_id])
  })
  res.json({ ok: true })
})

// 변환 실행. 원천 반입은 원천 재첨부 필수(값은 메모리에서만), 전량 합성은 레코드 수만 받는다
intake.post('/intake-batches/:id/transform-runs', requirePermission('intake.operate'), async (req, res) => {
  const b = await batchOr404(Number(req.params.id)); assertEditable(b.intake_status)
  const fields = await db.rows<{ field_id: number; field_name: string; sensitivity_kind: string; treatment: Treatment }>('SELECT field_id, field_name, sensitivity_kind, treatment FROM intake_field WHERE batch_id=? ORDER BY field_id', [b.batch_id])
  if (!fields.length) throw badRequest('변환할 항목이 없습니다. 먼저 원천을 첨부하거나 합성 항목을 정의하세요')
  let records: Record<string, string>[]
  if (b.intake_mode === 'synthetic_all') {
    const n = Number(req.body?.recordCount)
    if (!Number.isInteger(n) || n < 1 || n > 500) throw badRequest('합성 레코드 수(1~500)를 입력하세요')
    records = Array.from({ length: n }, () => ({}))
  } else {
    if (!intakeImportEnabled()) throw conflict('원천 반입 기능이 꺼져 있습니다.', { feature: 'intake_import_disabled' })
    records = Array.isArray(req.body?.records) ? req.body.records : []
    if (!records.length) throw badRequest('원천을 다시 첨부하세요. 원본 값은 저장하지 않으므로 변환마다 원천이 필요합니다')
  }
  const runId = await tx(async (c) => {
    const no = (await c.num('SELECT COALESCE(MAX(run_no),0) FROM transform_run WHERE batch_id=?', [b.batch_id])) + 1
    const r = (await c.exec('INSERT INTO transform_run (batch_id, run_no, executed_by) VALUES (?,?,?)', [b.batch_id, no, req.auth!.userId])).insertId
    const vals: unknown[][] = []
    records.forEach((rec, i) => fields.forEach((f, j) => vals.push([r, f.field_id, i + 1, transformValue(rec[f.field_name], f.treatment, f.sensitivity_kind, i + 1, j), f.treatment])))
    for (let k = 0; k < vals.length; k += 500) await c.exec('INSERT INTO masked_value (run_id, field_id, record_no, transformed_value, applied_treatment) VALUES ?', [vals.slice(k, k + 500)])
    return r
  })
  records.length = 0 // 원본 값 즉시 폐기
  res.status(201).json({ runId })
})

// 변환 회차 조회: 변환 값만
intake.get('/transform-runs/:id', requirePermission('intake.read'), async (req, res) => {
  const id = Number(req.params.id)
  const run = await db.one('SELECT run_id, batch_id, run_no, executed_at FROM transform_run WHERE run_id=?', [id])
  if (!run) throw notFound()
  const vals = await db.rows<{ record_no: number; field_name: string; transformed_value: string; applied_treatment: string }>(
    'SELECT v.record_no, f.field_name, v.transformed_value, v.applied_treatment FROM masked_value v JOIN intake_field f ON f.field_id=v.field_id WHERE v.run_id=? AND v.record_no<=50 ORDER BY v.record_no, f.field_id', [id])
  const recs = new Map<number, Record<string, string>>()
  for (const v of vals) { const r = recs.get(v.record_no) ?? { record_no: String(v.record_no) }; r[v.field_name] = v.transformed_value; recs.set(v.record_no, r) }
  res.json({ ...run, records: [...recs.values()], treatments: Object.fromEntries(vals.map((v) => [v.field_name, v.applied_treatment])) })
})
