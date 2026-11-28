// 서명된 httpOnly 쿠키 + 서버 측 세션(app_session). 활성 역할은 하나이며 요청마다 DB 에서 역할을 다시 읽는다 (R7, FR-002).
// 마지막 요청 후 IDLE_TIMEOUT_MIN 분이 지나면 만료된다. 시계는 시험을 위해 주입할 수 있다 (FR-007, T023).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { config } from './config.js'
import { db } from './db.js'
import { HttpError } from './errors.js'
import { can, ROLES, type Permission, type Role } from './rbac.js'

let clock = () => Date.now()
export const setClock = (fn: () => number) => { clock = fn }
export const resetClock = () => { clock = () => Date.now() }

const COOKIE = 'sasu_session'
const sign = (id: string) => createHmac('sha256', config.sessionSecret).update(id).digest('hex')

export interface Auth { sid: string; userId: number; roles: Role[]; activeRole: Role; displayName: string; expertJobs: string[] }
declare module 'express-serve-static-core' { interface Request { auth?: Auth; sessionExpired?: boolean } }

export function parseCookie(req: Request, name: string): string | undefined {
  for (const p of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = p.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
}
const secure = () => config.appEnv === 'production'
export async function createSession(res: Response, userId: number, activeRole: Role) {
  const id = randomBytes(24).toString('hex')
  await db.exec('INSERT INTO app_session (sid, user_id, active_role, last_seen) VALUES (?,?,?,?)', [id, userId, activeRole, clock()])
  res.setHeader('Set-Cookie', `${COOKIE}=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax${secure() ? '; Secure' : ''}`)
}
export async function destroySession(req: Request, res: Response) {
  const sid = readSid(req)
  if (sid) await db.exec('DELETE FROM app_session WHERE sid=?', [sid])
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
}
function readSid(req: Request): string | undefined {
  const raw = parseCookie(req, COOKIE)
  if (!raw) return
  const [id, sig] = raw.split('.')
  if (!id || !sig) return
  const a = Buffer.from(sig), b = Buffer.from(sign(id))
  return a.length === b.length && timingSafeEqual(a, b) ? id : undefined
}
export async function setActiveRole(sid: string, role: Role) { await db.exec('UPDATE app_session SET active_role=? WHERE sid=?', [role, sid]) }

// 인증이 있으면 req.auth 를 채운다. 없거나 무동작 만료이면 채우지 않는다.
export async function loadAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const sid = readSid(req)
    if (!sid) return next()
    const s = await db.one<{ user_id: number; active_role: Role; last_seen: number }>('SELECT user_id, active_role, last_seen FROM app_session WHERE sid=?', [sid])
    if (!s) return next()
    const now = clock()
    if (now - Number(s.last_seen) > config.idleTimeoutMin * 60_000) {
      await db.exec('DELETE FROM app_session WHERE sid=?', [sid])
      req.sessionExpired = true
      return next()
    }
    await db.exec('UPDATE app_session SET last_seen=? WHERE sid=?', [now, sid])
    const u = await db.one<{ display_name: string }>('SELECT display_name FROM app_user WHERE user_id=?', [s.user_id])
    if (!u) return next()
    const owned = (await db.rows<{ role: Role }>('SELECT role FROM user_role WHERE user_id=?', [s.user_id])).map((r) => r.role)
    const roles = ROLES.filter((r) => owned.includes(r))
    if (!roles.length) return next()
    let active = s.active_role
    if (!roles.includes(active)) { active = roles[0]!; await setActiveRole(sid, active) } // 회수가 바로 반영된다
    const jobs = (await db.rows<{ job_family: string }>('SELECT job_family FROM expert_job WHERE user_id=?', [s.user_id])).map((j) => j.job_family)
    req.auth = { sid, userId: s.user_id, roles, activeRole: active, displayName: u.display_name, expertJobs: jobs }
    next()
  } catch (e) { next(e) }
}
const unauth = (req: Request) => new HttpError(401, req.sessionExpired ? 'session_expired' : 'unauthenticated',
  req.sessionExpired ? `무동작 ${config.idleTimeoutMin}분이 지나 로그아웃되었습니다. 다시 로그인해 주세요.` : '로그인이 필요합니다. 인증 후 다시 시도해 주세요.')
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(unauth(req))
  next()
}
// 현재 활성 역할의 권한만 본다. 보유했지만 비활성인 역할은 쓸 수 없다.
export const requirePermission = (...ps: Permission[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) return next(unauth(req))
  if (!ps.some((p) => can(req.auth!.activeRole, p))) return next(new HttpError(403, 'forbidden', `현재 역할로는 이 작업을 할 수 없습니다.`))
  next()
}
