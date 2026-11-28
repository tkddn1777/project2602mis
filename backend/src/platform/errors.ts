import type { Request, Response, NextFunction } from 'express'

// contracts/openapi.yaml 의 오류 형식: { code, message, gate? }. 게이트 차단은 409 + GateBlock (T022)
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public gate?: Record<string, unknown>, public extra?: Record<string, unknown>) { super(message) }
}
export const problem = (res: Response, e: HttpError) => res.status(e.status).json({ code: e.code, message: e.message, gate: e.gate, ...(e.extra ?? {}) })
export const badRequest = (m: string) => new HttpError(400, 'bad_request', m)
export const forbidden = (m: string) => new HttpError(403, 'forbidden', m)
export const notFound = (m = '대상을 찾을 수 없습니다') => new HttpError(404, 'not_found', m)
export const conflict = (m: string, extra?: Record<string, unknown>) => new HttpError(409, 'conflict', m, undefined, extra)

interface SqlError { errno?: number; sqlState?: string; sqlMessage?: string }
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return problem(res, err)
  const e = err as SqlError
  // DB 이중 방어(트리거 SIGNAL 45000)에 막힌 경우: 규칙 위반으로 돌려준다 (원칙 II)
  if (e?.sqlState === '45000') return res.status(409).json({ code: 'db_rule', message: `데이터 규칙에 막혔습니다: ${e.sqlMessage}` })
  if (e?.errno === 1062) return res.status(409).json({ code: 'duplicate', message: '이미 같은 기록이 있습니다' })
  if (e?.errno === 4025 || e?.errno === 3819) return res.status(400).json({ code: 'constraint', message: '입력이 데이터 제약을 만족하지 않습니다' })
  if (e?.errno === 1452) return res.status(400).json({ code: 'reference', message: '참조 대상이 없습니다' })
  // 값 비기록: 메시지만 남긴다 (원칙 III, R13)
  console.error('[error]', err instanceof Error ? err.message : 'unknown')
  res.status(500).json({ code: 'internal', message: '서버 오류가 발생했습니다' })
}
