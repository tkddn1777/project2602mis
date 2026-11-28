// 값 비기록 로거: 요청·응답 본문과 입력값, 쿼리 문자열을 기록하지 않고 식별자·상태만 남긴다 (원칙 III, R13, T021)
import type { Request, Response, NextFunction } from 'express'

export function requestLog(req: Request, res: Response, next: NextFunction) {
  const t = Date.now()
  res.on('finish', () => {
    const path = req.originalUrl.split('?')[0]!.replace(/\/\d+(?=\/|$)/g, '/:id')
    const who = req.auth ? `u${req.auth.userId}/${req.auth.activeRole}` : '-'
    console.log(`[req] ${req.method} ${path} ${res.statusCode} ${Date.now() - t}ms ${who}`)
  })
  next()
}
export const log = (event: string, ids: Record<string, string | number | null | undefined> = {}) =>
  console.log(`[evt] ${event} ${Object.entries(ids).map(([k, v]) => `${k}=${v ?? '-'}`).join(' ')}`)
