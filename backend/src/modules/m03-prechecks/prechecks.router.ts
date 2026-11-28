// M03 사전 점검: 잔존 점검(G0, FR-013), 보안성 검토 결과(G1, FR-014, A5), AI 공급원 보안성 검토(FR-055).
// 쓰기 소유: residual_check, infosec_review, llm_provider_review (gate_event 는 M13 도우미로만)
// 검토 결과 기록은 보안 담당자만 할 수 있다. IT 담당자·관리자는 요청만 보낸다 (T054, T077).
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { badRequest, conflict, notFound } from '../../platform/errors.js'
import { detectKinds } from '../../platform/sensitive-patterns.js'
import { requirePermission } from '../../platform/session.js'
import { clearGate, raiseGate } from '../m13-evidence/gate.service.js'

export const prechecks = Router()
const SOURCE_LABEL: Record<string, string> = { work_history: '업무 처리 이력', error_log: '에러 로그', faq_log: 'FAQ 로그', synthetic: '합성' }

// 잔존 점검: 위치는 원천·레코드 번호·패턴 종류만 남기고 값은 남기지 않는다
prechecks.post('/transform-runs/:id/validate', requirePermission('intake.operate'), async (req, res) => {
  const runId = Number(req.params.id)
  const run = await db.one<{ batch_id: number; run_no: number }>('SELECT batch_id, run_no FROM transform_run WHERE run_id=?', [runId])
  if (!run) throw notFound()
  if (await db.one('SELECT 1 FROM loaded_dataset WHERE batch_id=?', [run.batch_id])) throw conflict('이미 탑재된 반입 건입니다')
  const last = await db.num('SELECT MAX(run_no) FROM transform_run WHERE batch_id=?', [run.batch_id])
  if (run.run_no !== last) throw conflict('최신 변환 회차만 점검할 수 있습니다')
  if (await db.one('SELECT 1 FROM residual_check WHERE run_id=?', [runId])) throw conflict('이미 점검한 회차입니다. 처리 방식을 바꿔 다시 변환하세요')
  const sources = await db.rows<{ source_id: number; source_kind: string }>('SELECT source_id, source_kind FROM intake_source WHERE batch_id=?', [run.batch_id])
  const vals = await db.rows<{ record_no: number; field_name: string; transformed_value: string }>(
    'SELECT v.record_no, f.field_name, v.transformed_value FROM masked_value v JOIN intake_field f ON f.field_id=v.field_id WHERE v.run_id=?', [runId])
  const findings: { source: string; record_no: number; field: string; pattern: string }[] = []
  for (const v of vals) for (const p of detectKinds(v.transformed_value)) findings.push({ source: SOURCE_LABEL[sources[0]!.source_kind] ?? sources[0]!.source_kind, record_no: v.record_no, field: v.field_name, pattern: p.label })
  const result = findings.length ? 'residual' : 'pass'
  await tx(async (c) => {
    for (const s of sources) await c.exec('INSERT INTO residual_check (run_id, source_id, result) VALUES (?,?,?)', [runId, s.source_id, result])
    if (result === 'residual') {
      const detail = findings.slice(0, 20).map((f) => `${f.source}·레코드 ${f.record_no}·${f.field}·${f.pattern}`).join(' / ')
      await raiseGate(c, 'G0', runId, detail)
    } else {
      // 재변환 통과: 이전 회차의 G0 를 해소 행위의 결과로 닫는다 (해제 유형 A)
      const prev = await c.rows<{ run_id: number }>('SELECT run_id FROM transform_run WHERE batch_id=? AND run_id<>?', [run.batch_id, runId])
      for (const p of prev) await clearGate(c, 'G0', p.run_id, req.auth!.userId)
    }
  })
  res.json({ result, findings: findings.slice(0, 50) })
})

prechecks.get('/intake-batches/:id/findings', requirePermission('intake.read'), async (req, res) => {
  const id = Number(req.params.id)
  res.json({
    residual: await db.rows(`SELECT r.run_no, c.result, c.checked_at, s.source_kind FROM residual_check c JOIN transform_run r ON r.run_id=c.run_id
      JOIN intake_source s ON s.source_id=c.source_id WHERE r.batch_id=? ORDER BY r.run_no DESC`, [id]),
    reviews: await db.rows(`SELECT i.result, i.doc_no, i.reviewed_at, p.display_name_masked AS recorded_by FROM infosec_review i
      JOIN v_user_public p ON p.user_id=i.recorded_by WHERE i.batch_id=? ORDER BY i.review_id DESC`, [id])
  })
})

// 보안성 검토 결과 입력: 보안 담당자 전용. 통과·미통과, 일자, 근거 문서 번호(필수), 입력자·시각
prechecks.post('/intake-batches/:id/infosec-reviews', requirePermission('infosec.record'), async (req, res) => {
  const id = Number(req.params.id)
  const { result, docNo } = req.body ?? {}
  if (result !== 'pass' && result !== 'fail') throw badRequest('검토 결과는 통과 또는 미통과입니다')
  if (!String(docNo ?? '').trim()) throw badRequest('근거 문서 번호를 입력하세요')
  if (!(await db.one('SELECT 1 FROM intake_batch WHERE batch_id=?', [id]))) throw notFound()
  if (await db.one('SELECT 1 FROM loaded_dataset WHERE batch_id=?', [id])) throw conflict('이미 탑재된 반입 건입니다')
  const reviewId = await tx(async (c) => {
    const r = (await c.exec('INSERT INTO infosec_review (batch_id, result, doc_no, recorded_by) VALUES (?,?,?,?)', [id, result, String(docNo).trim(), req.auth!.userId])).insertId
    if (result === 'fail') await raiseGate(c, 'G1', id, `보안성 검토 미통과 (근거 ${String(docNo).trim()})`)
    else await clearGate(c, 'G1', id, req.auth!.userId)
    return r
  })
  res.status(201).json({ reviewId })
})

// AI 공급원 보안성 검토 (FR-055). 조회는 IT·보안, 기록은 보안 담당자만
prechecks.get('/llm-provider-reviews', requirePermission('llm.review.read'), async (_req, res) => {
  res.json(await db.rows(`SELECT r.review_id, r.provider_key, r.result, r.doc_no, r.reviewed_at, p.display_name_masked AS recorded_by,
      (r.review_id = (SELECT x.review_id FROM llm_provider_review x WHERE x.provider_key=r.provider_key ORDER BY x.reviewed_at DESC, x.review_id DESC LIMIT 1)) AS is_latest
    FROM llm_provider_review r JOIN v_user_public p ON p.user_id=r.recorded_by ORDER BY r.review_id DESC`))
})
prechecks.post('/llm-provider-reviews', requirePermission('infosec.record'), async (req, res) => {
  const { providerKey, result, docNo } = req.body ?? {}
  if (!/^[a-z0-9-]{2,50}$/.test(providerKey ?? '')) throw badRequest('공급원 식별자를 입력하세요(영문 소문자·숫자·-)')
  if (result !== 'pass' && result !== 'fail') throw badRequest('검토 결과는 통과 또는 미통과입니다')
  if (!String(docNo ?? '').trim()) throw badRequest('근거 문서 번호를 입력하세요')
  const r = await db.exec('INSERT INTO llm_provider_review (provider_key, result, doc_no, recorded_by) VALUES (?,?,?,?)', [providerKey, result, String(docNo).trim(), req.auth!.userId])
  res.status(201).json({ reviewId: r.insertId })
})
