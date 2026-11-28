// M07 편성·배정 (US5, FR-030~033, T105, T106). 게시된 판만 편성하고, 이전 판을 담은 과정으로의 새 배정은 H3 로 막는다.
// 교육 기간·일정 항목은 만들지 않는다 (FR-030). 쓰기 소유: curriculum, curriculum_item, training_session, session_assignment
import { Router } from 'express'
import { db, tx } from '../../platform/db.js'
import { badRequest, conflict, HttpError, notFound } from '../../platform/errors.js'
import { requirePermission } from '../../platform/session.js'

export const curriculum = Router()
const JOBS = ['payroll', 'accounting', 'sales']

curriculum.get('/curricula', requirePermission('curriculum.manage'), async (_req, res) => {
  res.json(await db.rows(`SELECT c.curriculum_id, c.name, c.job_family, c.created_at, p.display_name_masked AS created_by,
      (SELECT COUNT(*) FROM curriculum_item i WHERE i.curriculum_id=c.curriculum_id) AS scenario_count,
      (SELECT GROUP_CONCAT(CONCAT(s.code,' v',v.version_no) ORDER BY s.code SEPARATOR ', ') FROM curriculum_item i JOIN scenario_version v ON v.version_id=i.version_id JOIN scenario s ON s.scenario_id=v.scenario_id WHERE i.curriculum_id=c.curriculum_id) AS scenarios,
      (SELECT COUNT(*) FROM v_assignment_stale st WHERE st.curriculum_id=c.curriculum_id) AS stale_items,
      (SELECT COUNT(*) FROM training_session t WHERE t.curriculum_id=c.curriculum_id) AS session_count,
      (SELECT COUNT(*) FROM session_assignment a JOIN training_session t ON t.training_session_id=a.training_session_id WHERE t.curriculum_id=c.curriculum_id) AS assigned
    FROM curriculum c JOIN v_user_public p ON p.user_id=c.created_by ORDER BY c.curriculum_id`))
})

// 편성 가능한 판: 현재 게시 판만
curriculum.get('/curricula-options', requirePermission('curriculum.manage'), async (_req, res) => {
  res.json({
    versions: await db.rows(`SELECT cv.version_id, cv.version_no, s.scenario_id, s.code, s.title, s.job_family FROM v_current_version cv JOIN scenario s ON s.scenario_id=cv.scenario_id ORDER BY s.job_family, s.code`),
    trainees: await db.rows(`SELECT p.user_id, p.display_name_masked AS name, p.job_family,
        (SELECT COUNT(*) FROM session_assignment a WHERE a.trainee_id=p.user_id) AS assignments
      FROM v_user_public p WHERE EXISTS (SELECT 1 FROM user_role r WHERE r.user_id=p.user_id AND r.role='trainee') ORDER BY p.user_id`)
  })
})

curriculum.post('/curricula', requirePermission('curriculum.manage'), async (req, res) => {
  const { name, jobFamily, versionIds } = req.body ?? {}
  if (!String(name ?? '').trim() || !JOBS.includes(jobFamily)) throw badRequest('과정명과 직무를 입력하세요')
  const ids: number[] = Array.isArray(versionIds) ? [...new Set(versionIds.map(Number))] : []
  if (!ids.length) throw badRequest('게시된 시나리오를 1개 이상 고르세요')
  const cur = await db.rows<{ version_id: number; scenario_id: number }>('SELECT version_id, scenario_id FROM v_current_version WHERE version_id IN (?)', [ids])
  if (cur.length !== ids.length) throw conflict('현재 게시 판만 편성할 수 있습니다 (초안·이전 판 제외)')
  if (new Set(cur.map((c) => c.scenario_id)).size !== cur.length) throw badRequest('같은 시나리오의 판을 두 번 넣을 수 없습니다')
  const id = await tx(async (c) => {
    const cid = (await c.exec('INSERT INTO curriculum (name, job_family, created_by) VALUES (?,?,?)', [String(name).trim(), jobFamily, req.auth!.userId])).insertId
    for (const v of ids) await c.exec('INSERT INTO curriculum_item (curriculum_id, version_id) VALUES (?,?)', [cid, v])
    return cid
  })
  res.status(201).json({ curriculumId: id })
})

curriculum.get('/curricula/:id', requirePermission('curriculum.manage'), async (req, res) => {
  const id = Number(req.params.id)
  const c = await db.one('SELECT curriculum_id, name, job_family, created_at FROM curriculum WHERE curriculum_id=?', [id])
  if (!c) throw notFound()
  const items = await db.rows(`SELECT i.version_id, v.version_no, s.scenario_id, s.code, s.title, s.job_family, d.display_status,
      st.current_version_id, st.current_version_no, (st.version_id IS NOT NULL) AS stale
    FROM curriculum_item i JOIN scenario_version v ON v.version_id=i.version_id JOIN scenario s ON s.scenario_id=v.scenario_id
    JOIN v_version_display d ON d.version_id=i.version_id LEFT JOIN v_assignment_stale st ON st.curriculum_id=i.curriculum_id AND st.version_id=i.version_id
    WHERE i.curriculum_id=? ORDER BY s.code`, [id])
  const sessions = await db.rows<{ training_session_id: number }>('SELECT training_session_id, name FROM training_session WHERE curriculum_id=? ORDER BY training_session_id', [id])
  const assignments = await db.rows(`SELECT a.assignment_id, a.training_session_id, p.display_name_masked AS trainee, p.job_family, a.assigned_at, k.done_scenarios, k.total_scenarios, k.judgment_status, k.issue_status
    FROM session_assignment a JOIN training_session t ON t.training_session_id=a.training_session_id JOIN v_user_public p ON p.user_id=a.trainee_id
    JOIN v_assignment_kpi k ON k.assignment_id=a.assignment_id WHERE t.curriculum_id=? ORDER BY a.assignment_id`, [id])
  res.json({ ...c, items, sessions, assignments })
})

// 게시 판 고정과 최신 판 교체: 이전 판 항목을 현재 게시 판으로 바꾼다 (기존 배정의 이수는 줄지 않는다, F2)
curriculum.post('/curricula/:id/pin', requirePermission('curriculum.manage'), async (req, res) => {
  const id = Number(req.params.id)
  const stale = await db.rows<{ version_id: number; current_version_id: number | null }>('SELECT version_id, current_version_id FROM v_assignment_stale WHERE curriculum_id=?', [id])
  if (!stale.length) return res.json({ replaced: 0 })
  if (stale.some((s) => !s.current_version_id)) throw conflict('게시 판이 없는 시나리오가 있어 교체할 수 없습니다. 해당 시나리오를 과정에서 빼세요')
  await tx(async (c) => {
    for (const s of stale) await c.exec('UPDATE curriculum_item SET version_id=? WHERE curriculum_id=? AND version_id=?', [s.current_version_id, id, s.version_id])
  })
  res.json({ replaced: stale.length })
})

curriculum.post('/curricula/:id/training-sessions', requirePermission('curriculum.manage'), async (req, res) => {
  const id = Number(req.params.id)
  if (!(await db.one('SELECT 1 FROM curriculum WHERE curriculum_id=?', [id]))) throw notFound()
  const name = String(req.body?.name ?? '').trim()
  if (!name) throw badRequest('세션명을 입력하세요')
  const r = await db.exec('INSERT INTO training_session (curriculum_id, name) VALUES (?,?)', [id, name])
  res.status(201).json({ trainingSessionId: r.insertId })
})

// 배정 (H3): 서비스에서 강제하고 trg_assignment_bi 가 한 번 더 막는다. 직무 불일치는 막지 않고 안내만
curriculum.post('/training-sessions/:id/assignments', requirePermission('curriculum.manage'), async (req, res) => {
  const sid = Number(req.params.id)
  const s = await db.one<{ curriculum_id: number; job_family: string }>('SELECT t.curriculum_id, c.job_family FROM training_session t JOIN curriculum c ON c.curriculum_id=t.curriculum_id WHERE t.training_session_id=?', [sid])
  if (!s) throw notFound()
  const stale = await db.rows<{ version_no: number; current_version_no: number | null }>('SELECT version_no, current_version_no FROM v_assignment_stale WHERE curriculum_id=?', [s.curriculum_id])
  if (stale.length) throw new HttpError(409, 'h3_stale_version', '과정에 현재 게시 판이 아닌 판이 있어 배정할 수 없습니다. "최신 게시 판으로 교체" 후 배정하세요', undefined, { stale })
  const ids: number[] = Array.isArray(req.body?.traineeIds) ? [...new Set(req.body.traineeIds.map(Number))] as number[] : []
  if (!ids.length) throw badRequest('배정할 신입사원을 고르세요')
  const trainees = await db.rows<{ user_id: number; job_family: string | null }>("SELECT u.user_id, u.job_family FROM app_user u JOIN user_role r ON r.user_id=u.user_id AND r.role='trainee' WHERE u.user_id IN (?)", [ids])
  if (trainees.length !== ids.length) throw badRequest('신입사원 역할이 없는 사용자가 있습니다')
  const added = await tx(async (c) => {
    let n = 0
    for (const t of trainees) n += (await c.exec('INSERT IGNORE INTO session_assignment (training_session_id, trainee_id, assigned_by) VALUES (?,?,?)', [sid, t.user_id, req.auth!.userId])).affectedRows
    return n
  })
  const mismatch = trainees.filter((t) => t.job_family && t.job_family !== s.job_family).length
  res.status(201).json({ added, notice: mismatch ? `과정 직무와 다른 직무의 신입사원 ${mismatch}명이 포함되었습니다. 의도한 배정인지 확인하세요` : null })
})
