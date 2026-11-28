// fetch 클라이언트 (T040). 오류 형식은 contracts/openapi.yaml 의 { code, message, gate? } 이다.
export interface GateInfo {
  gate_code: string; gate_name: string; release_type: string; standard_message: string
  releaser: string; next_action: string; detail: string | null; event_id?: number; [k: string]: unknown
}
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public gate?: GateInfo, public data: Record<string, unknown> = {}) { super(message) }
}
type Listener = (e: ApiError) => void
const listeners: Listener[] = []
export const onUnauthorized = (fn: Listener) => listeners.push(fn)

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch('/api/v1' + path, {
    method: init.method ?? 'GET', credentials: 'same-origin',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new ApiError(res.status, data.code ?? 'error', data.message ?? '요청을 처리하지 못했습니다', data.gate, data)
    if (res.status === 401 && path !== '/me') listeners.forEach((l) => l(e))
    throw e
  }
  return data as T
}
export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body })
export const put = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'PUT', body })
export const patch = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'PATCH', body })
export const del = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' })
