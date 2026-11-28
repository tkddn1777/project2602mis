// M12 수료증 발급 (US6, FR-074, R11, T116). 최신 판정이 충족일 때만(G8), 시도마다 기록, 실패는 G9 로 재시도 대상.
// 발급 완료 후 재발급은 거부하고, 무응답은 실패로 기록하되 멱등성 키로 중복 발급을 막는다.
// 쓰기 소유: certificate_issue
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { badRequest } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'
import { testCertificate, type CertMode } from '../../adapters/certificate/index.js'
import { clearGate, gateBlock, gateInfo, raiseGate } from '../m13-evidence/gate.service.js'

export const certificate = Router()

certificate.post('/certificates/dispatch', requirePermission('completion.manage'), async (req, res) => {
  const ids: number[] = Array.isArray(req.body?.assignmentIds) ? [...new Set(req.body.assignmentIds.map(Number))] as number[] : []
  if (!ids.length) throw badRequest('발급할 배정을 고르세요')
  if (config.certAdapter !== 'test') throw badRequest('수료증 발급 시스템 연동이 설정되지 않았습니다')
  const mode: CertMode | undefined = ['success', 'failure', 'noresponse'].includes(req.body?.testMode) ? req.body.testMode : undefined
  const results = []
  for (const id of ids) {
    const j = await db.one<{ judgment_id: number; result: string; trainee: string; curriculum: string }>(`SELECT lj.judgment_id, lj.result, p.display_name_masked AS trainee, c.name AS curriculum
      FROM v_latest_judgment lj JOIN session_assignment sa ON sa.assignment_id=lj.assignment_id JOIN v_user_public p ON p.user_id=sa.trainee_id
      JOIN training_session ts ON ts.training_session_id=sa.training_session_id JOIN curriculum c ON c.curriculum_id=ts.curriculum_id WHERE lj.assignment_id=?`, [id])
    if (!j || j.result !== 'met') { results.push({ assignmentId: id, status: 'blocked', gate: await gateInfo('G8', j ? '최신 판정이 미충족입니다' : '수료 판정 이력이 없습니다') }); continue }
    if (await db.one("SELECT 1 FROM certificate_issue c JOIN completion_judgment x ON x.judgment_id=c.judgment_id WHERE x.assignment_id=? AND c.result='issued'", [id])) {
      results.push({ assignmentId: id, status: 'already_issued' }); continue
    }
    const r = await testCertificate.issue({ idempotencyKey: `assignment-${id}`, traineeRef: j.trainee, curriculum: j.curriculum }, mode)
    await tx(async (c) => {
      const issueId = (await c.exec('INSERT INTO certificate_issue (judgment_id, attempted_by, result, external_ref, failure_detail) VALUES (?,?,?,?,?)',
        [j.judgment_id, req.auth!.userId, r.ok ? 'issued' : 'failed', r.externalRef ?? null, r.ok ? null : r.failure])).insertId
      const prev = await c.rows<{ issue_id: number }>("SELECT issue_id FROM certificate_issue WHERE judgment_id=? AND issue_id<>? AND result='failed'", [j.judgment_id, issueId])
      if (r.ok) for (const p of prev) await clearGate(c, 'G9', p.issue_id, req.auth!.userId) // 재시도 성공이 G9 해소
      else {
        for (const p of prev) await clearGate(c, 'G9', p.issue_id, req.auth!.userId) // 최신 실패 1건만 열어 둔다
        await raiseGate(c, 'G9', issueId, r.failure ?? '발급 실패')
      }
    })
    results.push({ assignmentId: id, status: r.ok ? 'issued' : 'failed', externalRef: r.externalRef ?? null, gate: r.ok ? null : await gateInfo('G9', r.failure) })
  }
  if (ids.length === 1 && results[0]!.status === 'blocked') throw await gateBlock('G8', (results[0]!.gate as { detail: string }).detail)
  res.status(201).json(results)
})
