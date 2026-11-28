// M04 탑재 승인(H1, FR-014, FR-015, T055). G0·G1 을 서비스에서 강제하고 DB 트리거가 한 번 더 막는다.
// 쓰기 소유: loaded_dataset
import { Router } from 'express'
import { db } from '../../platform/db.js'
import { conflict, notFound } from '../../platform/errors.js'
import { requireAuth, requirePermission } from '../../platform/session.js'
import { gateBlock } from '../m13-evidence/gate.service.js'

export const loading = Router()

loading.post('/intake-batches/:id/approve', requirePermission('intake.operate'), async (req, res) => {
  const id = Number(req.params.id)
  const s = await db.one<{ intake_status: string; last_run_id: number | null }>('SELECT intake_status, last_run_id FROM v_intake_status WHERE batch_id=?', [id])
  if (!s) throw notFound()
  if (s.intake_status === 'loaded') throw conflict('이미 탑재된 반입 건입니다 (반입 건당 탑재 1회)')
  if (!s.last_run_id) throw conflict('변환을 먼저 실행하세요')
  if (s.intake_status === 'blocked_g0') {
    const ev = await db.one<{ detail: string }>("SELECT detail FROM gate_event WHERE gate_code='G0' AND subject_id=? AND cleared_at IS NULL", [s.last_run_id])
    throw await gateBlock('G0', ev?.detail ?? null)
  }
  if (!(await db.one('SELECT 1 FROM residual_check WHERE run_id=?', [s.last_run_id]))) throw conflict('최신 변환 회차의 잔존 점검을 먼저 실행하세요')
  const review = await db.one<{ review_id: number; result: string }>('SELECT review_id, result FROM infosec_review WHERE batch_id=? ORDER BY reviewed_at DESC, review_id DESC LIMIT 1', [id])
  if (!review || review.result !== 'pass') throw await gateBlock('G1', review ? '최신 보안성 검토 결과가 미통과입니다' : '보안성 검토 결과가 아직 입력되지 않았습니다')
  const r = await db.exec('INSERT INTO loaded_dataset (batch_id, run_id, review_id, approved_by) VALUES (?,?,?,?)', [id, s.last_run_id, review.review_id, req.auth!.userId])
  res.status(201).json({ datasetId: r.insertId })
})

// 탑재 데이터셋: 변환 값만 (실습 화면도 이 값만 본다)
loading.get('/loaded-datasets', requireAuth, async (_req, res) => {
  res.json(await db.rows(`SELECT d.dataset_id, b.batch_code, d.loaded_at, (SELECT COUNT(DISTINCT v.record_no) FROM v_loaded_value v WHERE v.dataset_id=d.dataset_id) AS records
    FROM loaded_dataset d JOIN intake_batch b ON b.batch_id=d.batch_id ORDER BY d.dataset_id DESC`))
})
loading.get('/loaded-datasets/:id', requireAuth, async (req, res) => {
  const vals = await db.rows<{ record_no: number; field_name: string; transformed_value: string }>('SELECT record_no, field_name, transformed_value FROM v_loaded_value WHERE dataset_id=? ORDER BY record_no LIMIT 2000', [Number(req.params.id)])
  const recs = new Map<number, Record<string, string>>()
  for (const v of vals) { const r = recs.get(v.record_no) ?? {}; r[v.field_name] = v.transformed_value; recs.set(v.record_no, r) }
  res.json({ datasetId: Number(req.params.id), records: [...recs.entries()].map(([n, r]) => ({ record_no: n, ...r })) })
})
