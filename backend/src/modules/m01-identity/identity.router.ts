// M01 인증·역할 (FR-001, 002, 004, 006, 007, T033~T035, T131, T133). 자체 비밀번호와 가입 수단은 없다.
// 쓰기 소유: app_user, user_role, user_role_audit, expert_job, auth_attempt, holiday, app_session
import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { db, tx } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { badRequest, forbidden, HttpError, notFound } from '../../platform/errors.js'
import { effectivePermissions, testEnvironment, PERMISSION_LABEL, ROLES, ROLE_LABEL, type Role } from '../../platform/rbac.js'
import { createSession, destroySession, requireAuth, requirePermission, setActiveRole } from '../../platform/session.js'
import { realSso } from '../../adapters/sso/index.js'
import { gateBlock, raiseGate } from '../m13-evidence/gate.service.js'
import { insertAccessRequest } from '../m13-evidence/requests.service.js'

export const identity = Router()
const JOBS = ['payroll', 'accounting', 'sales']
const maskName = (n: string) => (n.length <= 1 ? n : n[0] + '*'.repeat(Math.min(n.length - 1, 2)))

async function me(userId: number, roles: Role[], activeRole: Role) {
  const u = await db.one<{ display_name: string; job_family: string | null }>('SELECT display_name, job_family FROM app_user WHERE user_id=?', [userId])
  const jobs = (await db.rows<{ job_family: string }>('SELECT job_family FROM expert_job WHERE user_id=?', [userId])).map((j) => j.job_family)
  return {
    userId, displayName: u?.display_name ?? '', nameMasked: maskName(u?.display_name ?? ''), jobFamily: u?.job_family ?? null,
    roles, activeRole, roleLabels: Object.fromEntries(roles.map((r) => [r, ROLE_LABEL[r]])),
    permissions: effectivePermissions(activeRole), permissionLabels: effectivePermissions(activeRole).map((p) => PERMISSION_LABEL[p]), testEnvironment: testEnvironment(), expertJobs: jobs,
    idleTimeoutMin: config.idleTimeoutMin, testAuth: config.testAuth, testLlm: config.testLlm
  }
}

// 실제 SSO: 연동 정보가 없으면 비활성 (R7)
identity.get('/auth/login', (_req, res) => {
  if (!realSso.configured) throw new HttpError(503, 'sso_not_configured', '사내 SSO 연동 정보가 아직 설정되지 않았습니다. 시험용 인증으로 로그인하세요.')
  res.redirect(302, realSso.loginUrl(randomBytes(12).toString('hex')))
})
identity.get('/auth/callback', () => { throw new HttpError(503, 'sso_not_configured', '사내 SSO 연동 정보가 아직 설정되지 않았습니다.') })

// 시험용 인증 계정 목록. 이름은 마스킹해서 보인다 (FR-080). 운영(SSO)에서는 존재하지 않는다.
identity.get('/auth/test-accounts', async (_req, res) => {
  if (!config.testAuth) throw new HttpError(404, 'disabled', '시험용 인증이 꺼져 있습니다')
  const users = await db.rows<{ user_id: number; display_name: string; job_family: string | null }>('SELECT user_id, display_name, job_family FROM app_user ORDER BY user_id')
  const roles = await db.rows<{ user_id: number; role: Role }>('SELECT user_id, role FROM user_role')
  const jobs = await db.rows<{ user_id: number; job_family: string }>('SELECT user_id, job_family FROM expert_job')
  res.json(users.map((u) => ({
    userId: u.user_id, nameMasked: maskName(u.display_name), jobFamily: u.job_family,
    roles: ROLES.filter((r) => roles.some((x) => x.user_id === u.user_id && x.role === r)),
    expertJobs: jobs.filter((j) => j.user_id === u.user_id).map((j) => j.job_family)
  })).filter((u) => u.roles.length))
})

identity.post('/auth/test-login', async (req, res) => {
  if (!config.testAuth) throw new HttpError(404, 'disabled', '시험용 인증이 꺼져 있습니다')
  const { userId, role, simulateFailure } = req.body ?? {}
  const u = simulateFailure ? undefined : await db.one<{ user_id: number; sso_subject: string }>('SELECT user_id, sso_subject FROM app_user WHERE user_id=?', [Number(userId)])
  if (!u) {
    const attempt = await tx(async (c) => {
      const a = (await c.exec("INSERT INTO auth_attempt (sso_subject, user_id, result) VALUES (?, NULL, 'fail')", [simulateFailure ? 'test.unidentified' : `test.unknown.${Number(userId) || 0}`])).insertId
      await raiseGate(c, 'G3', a, simulateFailure ? '시험용 인증 실패' : '등록되지 않은 계정')
      return a
    })
    const g = await gateBlock('G3', 'SSO 인증에 실패했습니다', { authAttemptId: attempt })
    throw new HttpError(401, 'auth_failed', g.message, g.gate)
  }
  const owned = (await db.rows<{ role: Role }>('SELECT role FROM user_role WHERE user_id=?', [u.user_id])).map((r) => r.role)
  const have = ROLES.filter((r) => owned.includes(r))
  if (!have.length) throw forbidden('부여된 역할이 없습니다. IT 담당자에게 문의해 주세요.')
  const active: Role = have.includes(role) ? role : have[0]!
  await db.exec("INSERT INTO auth_attempt (sso_subject, user_id, result) VALUES (?,?,'success')", [u.sso_subject, u.user_id])
  await createSession(res, u.user_id, active)
  res.json(await me(u.user_id, have, active))
})

// G3 접근 권한 확인 요청: 미식별 실패자도 가능, 중복 발송 거부, 개인 작업 내용 없음 (FR-004, F4)
identity.post('/auth-attempts/:id/access-requests', async (req, res) => {
  const id = Number(req.params.id)
  const ev = await db.one<{ event_id: number }>("SELECT event_id FROM gate_event WHERE gate_code='G3' AND subject_type='auth_attempt' AND subject_id=?", [id])
  if (!ev) throw notFound('인증 시도를 찾을 수 없습니다')
  if (await db.one("SELECT 1 FROM work_request WHERE event_id=? AND request_kind='access_check'", [ev.event_id])) throw new HttpError(409, 'duplicate_request', '이미 요청이 접수되었습니다. IT 담당자의 확인을 기다려 주세요.')
  await insertAccessRequest(db, ev.event_id, id)
  res.status(201).json({ ok: true })
})

identity.post('/auth/logout', async (req, res) => { await destroySession(req, res); res.status(204).end() })
identity.get('/me', requireAuth, async (req, res) => res.json(await me(req.auth!.userId, req.auth!.roles, req.auth!.activeRole)))

// 활성 역할 전환: 보유한 역할로만. 전환하면 작업 목록·화면 권한이 즉시 따른다 (FR-002)
identity.post('/auth/switch-role', requireAuth, async (req, res) => {
  const role = req.body?.role as Role
  if (!req.auth!.roles.includes(role)) throw forbidden('보유하지 않은 역할로는 전환할 수 없습니다')
  await setActiveRole(req.auth!.sid, role)
  res.json(await me(req.auth!.userId, req.auth!.roles, role))
})

// 사용자·역할 (이름·계정은 마스킹 뷰로만 표출)
identity.get('/users', requirePermission('user.read'), async (_req, res) => {
  const users = await db.rows<{ user_id: number; display_name_masked: string; login_id_masked: string; job_family: string | null }>('SELECT * FROM v_user_public ORDER BY user_id')
  const roles = await db.rows<{ user_id: number; role: Role }>('SELECT user_id, role FROM user_role')
  const jobs = await db.rows<{ user_id: number; job_family: string }>('SELECT user_id, job_family FROM expert_job')
  const last = await db.rows<{ user_id: number; at: string }>("SELECT user_id, MAX(attempted_at) AS at FROM auth_attempt WHERE result='success' GROUP BY user_id")
  res.json(users.map((u) => ({
    userId: u.user_id, name: u.display_name_masked, loginId: u.login_id_masked, jobFamily: u.job_family,
    roles: ROLES.filter((r) => roles.some((x) => x.user_id === u.user_id && x.role === r)),
    expertJobs: jobs.filter((j) => j.user_id === u.user_id).map((j) => j.job_family),
    lastLogin: last.find((l) => l.user_id === u.user_id)?.at ?? null
  })))
})
// 접근 권한 확인 요청(G3) 목록: IT 가 처리
identity.get('/access-requests', requirePermission('role.grant'), async (_req, res) => {
  res.json(await db.rows(`SELECT w.request_id, w.requested_at, a.auth_id, a.attempted_at, e.detail, e.cleared_at FROM work_request w
    JOIN gate_event e ON e.event_id=w.event_id JOIN auth_attempt a ON a.auth_id=w.requester_auth_id WHERE w.request_kind='access_check' ORDER BY w.request_id DESC`))
})

// 역할 부여·회수는 IT 전용이며 본인 대상은 거부한다 (자기 권한 상승 방지). 변경자와 시각을 남긴다.
identity.put('/users/:id/roles/:role', requirePermission('role.grant'), async (req, res) => {
  const uid = Number(req.params.id), role = req.params.role as Role
  if (!ROLES.includes(role)) throw badRequest('알 수 없는 역할입니다')
  if (uid === req.auth!.userId) throw forbidden('본인의 역할은 바꿀 수 없습니다')
  const jobs: string[] = Array.isArray(req.body?.jobFamilies) ? [...new Set(req.body.jobFamilies as string[])] : []
  if (role === 'expert' && (!jobs.length || jobs.some((j) => !JOBS.includes(j)))) throw badRequest('현업 전문가는 담당 직무(급여·회계·영업)를 1개 이상 지정해야 합니다')
  if (!(await db.one('SELECT 1 FROM app_user WHERE user_id=?', [uid]))) throw notFound('사용자를 찾을 수 없습니다')
  await tx(async (c) => {
    await c.exec('INSERT IGNORE INTO user_role (user_id, role) VALUES (?,?)', [uid, role])
    if (role === 'expert') {
      await c.exec('DELETE FROM expert_job WHERE user_id=?', [uid])
      for (const j of jobs) await c.exec('INSERT INTO expert_job (user_id, job_family) VALUES (?,?)', [uid, j])
    }
    await c.exec("INSERT INTO user_role_audit (user_id, role, action, job_family, changed_by) VALUES (?,?,'grant',?,?)", [uid, role, role === 'expert' ? jobs.join(',') : null, req.auth!.userId])
  })
  res.json({ ok: true })
})
identity.delete('/users/:id/roles/:role', requirePermission('role.grant'), async (req, res) => {
  const uid = Number(req.params.id), role = req.params.role as Role
  if (uid === req.auth!.userId) throw forbidden('본인의 역할은 바꿀 수 없습니다')
  await tx(async (c) => {
    const r = await c.exec('DELETE FROM user_role WHERE user_id=? AND role=?', [uid, role])
    if (role === 'expert') await c.exec('DELETE FROM expert_job WHERE user_id=?', [uid])
    if (r.affectedRows) await c.exec("INSERT INTO user_role_audit (user_id, role, action, changed_by) VALUES (?,?,'revoke',?)", [uid, role, req.auth!.userId])
  })
  res.json({ ok: true })
})
identity.get('/role-audit', requirePermission('audit.read'), async (_req, res) => {
  res.json(await db.rows(`SELECT a.audit_id, p.display_name_masked AS name, a.role, a.action, a.job_family, c.display_name_masked AS changed_by, a.changed_at
    FROM user_role_audit a JOIN v_user_public p ON p.user_id=a.user_id JOIN v_user_public c ON c.user_id=a.changed_by ORDER BY a.audit_id DESC LIMIT 200`))
})

// 공휴일 목록: 영업일 계산용 (A24). 조회는 로그인 사용자, 등록·삭제는 IT. 변경자·시각을 남긴다.
identity.get('/holidays', requireAuth, async (_req, res) => res.json(await db.rows(`SELECT h.holiday_date, h.name, h.registered_at, p.display_name_masked AS registered_by
  FROM holiday h JOIN v_user_public p ON p.user_id=h.registered_by ORDER BY h.holiday_date`)))
identity.post('/holidays', requirePermission('holiday.manage'), async (req, res) => {
  const { date, name } = req.body ?? {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !String(name ?? '').trim()) throw badRequest('날짜(YYYY-MM-DD)와 이름이 필요합니다')
  await db.exec('REPLACE INTO holiday (holiday_date, name, registered_by) VALUES (?,?,?)', [date, String(name).trim(), req.auth!.userId])
  res.status(201).json({ ok: true })
})
identity.delete('/holidays/:date', requirePermission('holiday.manage'), async (req, res) => {
  await db.exec('DELETE FROM holiday WHERE holiday_date=?', [req.params.date]); res.status(204).end()
})
