// AI 전송 기록 감사 조회 (FR-084, T078). 보안 담당자 전용 — IT·관리자는 403.
import { Router } from 'express'
import { db } from '../../platform/db.js'
import { requirePermission } from '../../platform/session.js'

export const transmissions = Router()
transmissions.get('/llm-transmissions', requirePermission('llm.audit'), async (req, res) => {
  const limit = Math.min(200, Number(req.query.limit ?? 100))
  res.json(await db.rows(`SELECT transmission_id, provider_key, purpose, turn_id, line_id, payload, sent_at, result
    FROM llm_transmission ORDER BY transmission_id DESC LIMIT ?`, [limit]))
})
