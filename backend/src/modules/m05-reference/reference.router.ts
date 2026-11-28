// M05 참조: SOP 조문 검색·원문 (FR-022, FR-054, T062)과 판에 귀속된 클론 화면 정의 (R9, FR-026, T063).
// 쓰기 소유: clone_screen, clone_field (sop_document·sop_clause 는 시드/콘텐츠 반입으로만)
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { badRequest, conflict, forbidden, notFound } from '../../platform/errors.js'
import { requireAuth, requirePermission } from '../../platform/session.js'

export const reference = Router()

reference.get('/sop-clauses', requirePermission('sop.read'), async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  const job = String(req.query.job ?? '')
  const where: string[] = []; const p: unknown[] = []
  if (q) { where.push('(c.clause_code LIKE ? OR c.body LIKE ? OR d.title LIKE ?)'); p.push(`%${q}%`, `%${q}%`, `%${q}%`) }
  if (job) { where.push('d.title LIKE ?'); p.push(`${({ payroll: '급여', accounting: '회계', sales: '영업' } as Record<string, string>)[job] ?? job}%`) }
  res.json(await db.rows(`SELECT c.clause_id, d.title AS document, c.clause_code, c.body,
      (SELECT COUNT(*) FROM step_clause_link l WHERE l.clause_id=c.clause_id) AS linked_steps
    FROM sop_clause c JOIN sop_document d ON d.doc_id=c.doc_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.doc_id, c.clause_code`, p))
})
reference.get('/sop-clauses/:id', requirePermission('sop.read'), async (req, res) => {
  const c = await db.one('SELECT c.clause_id, d.title AS document, c.clause_code, c.body FROM sop_clause c JOIN sop_document d ON d.doc_id=c.doc_id WHERE c.clause_id=?', [Number(req.params.id)])
  if (!c) throw notFound('조문을 찾을 수 없습니다')
  res.json(c)
})

// 클론 화면 정의 조회: 판 귀속. 이전 판 실습은 당시 정의로 보인다
reference.get('/clone-screens/:key', requireAuth, async (req, res) => {
  const versionId = Number(req.query.versionId)
  if (!versionId) throw badRequest('versionId 가 필요합니다')
  const s = await db.one('SELECT version_id, screen_key, program_name, title FROM clone_screen WHERE version_id=? AND screen_key=?', [versionId, req.params.key])
  if (!s) throw notFound('클론 화면 정의가 없습니다')
  const fields = await db.rows(`SELECT f.field_key, f.sort_no, f.label, f.field_type, f.rule, f.error_code, m.message_text AS error_text, f.dataset_field_name
    FROM clone_field f LEFT JOIN clone_error_message m ON m.error_code=f.error_code WHERE f.version_id=? AND f.screen_key=? ORDER BY f.sort_no`, [versionId, req.params.key])
  res.json({ ...s, fields })
})
reference.get('/clone-error-messages', requireAuth, async (_req, res) => res.json(await db.rows('SELECT error_code, message_text FROM clone_error_message ORDER BY error_code')))

// 클론 화면 정의 쓰기: 담당 직무 전문가만, 게시된 판은 409 (트리거가 한 번 더 막는다)
reference.put('/scenario-versions/:id/clone-screens/:key', requirePermission('scenario.author'), async (req, res) => {
  const vid = Number(req.params.id), key = String(req.params.key)
  const v = await db.one<{ status: string; job_family: string }>('SELECT v.status, s.job_family FROM scenario_version v JOIN scenario s ON s.scenario_id=v.scenario_id WHERE v.version_id=?', [vid])
  if (!v) throw notFound()
  if (!req.auth!.expertJobs.includes(v.job_family)) throw forbidden('담당 직무가 아닌 시나리오의 화면 정의는 바꿀 수 없습니다')
  if (v.status === 'published') throw conflict('게시된 판의 화면 정의는 바꿀 수 없습니다. 새 판을 만드세요')
  if (!/^[A-Z0-9_]{2,50}$/.test(key)) throw badRequest('화면 키는 영문 대문자·숫자·_ 입니다')
  const { programName, title, fields } = req.body ?? {}
  if (!programName || !title || !Array.isArray(fields)) throw badRequest('프로그램 이름, 화면 제목, 필드 목록이 필요합니다')
  await tx(async (c) => {
    await c.exec('DELETE FROM clone_field WHERE version_id=? AND screen_key=?', [vid, key])
    await c.exec('INSERT INTO clone_screen (version_id, screen_key, program_name, title) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE program_name=VALUES(program_name), title=VALUES(title)', [vid, key, programName, title])
    let n = 0
    for (const f of fields) {
      n++
      await c.exec('INSERT INTO clone_field (version_id, screen_key, field_key, sort_no, label, field_type, rule, error_code, dataset_field_name) VALUES (?,?,?,?,?,?,?,?,?)',
        [vid, key, f.fieldKey, n, f.label, f.fieldType, f.rule ? JSON.stringify(f.rule) : null, f.errorCode ?? null, f.datasetFieldName ?? null])
    }
  })
  res.json({ ok: true })
})
