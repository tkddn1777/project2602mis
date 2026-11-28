// M14 AI 전송 단일 지점 (R6, FR-053, FR-055, FR-084, T075).
// 공급원 보안성 검토 통과 확인 → 민감 패턴 점검 → 어댑터 호출(허용 시간 A4) → llm_transmission 기록(실제 전송 내용).
import { config } from '../../platform/config.js'
import { db } from '../../platform/db.js'
import { log } from '../../platform/logger.js'
import { detectKinds } from '../../platform/sensitive-patterns.js'
import { llmAdapter, type LlmAdapter } from '../../adapters/llm/index.js'

export const CITE_CONSTRAINT = '해당 단계에 연결된 SOP 조문만 인용할 것. 연결되지 않은 조문이나 외부 지식을 근거로 쓰지 말 것.'

export type Outcome<T> =
  | { status: 'ok'; data: T; ms: number }
  | { status: 'timeout' | 'error' | 'unapproved' | 'sensitive' | 'disabled'; ms: number }

export async function providerApproved(provider = config.llmProvider): Promise<boolean> {
  if (!provider) return false
  const r = await db.one<{ result: string }>('SELECT result FROM llm_provider_review WHERE provider_key=? ORDER BY reviewed_at DESC, review_id DESC LIMIT 1', [provider])
  return r?.result === 'pass'
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('__timeout__')), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

// payload 에는 변환 값·조문·제출·질문만 담는다. 호출자가 만든 payload 를 그대로 기록한다.
export async function transmit<T>(purpose: 'feedback' | 'narrative', target: { turnId?: number; lineId?: number },
  payload: Record<string, unknown>, call: (a: LlmAdapter) => Promise<T>): Promise<Outcome<T>> {
  const t0 = Date.now()
  const adapter = llmAdapter()
  if (!adapter) return { status: 'disabled', ms: 0 }
  if (!(await providerApproved(adapter.key))) return { status: 'unapproved', ms: 0 }
  const text = JSON.stringify(payload)
  if (detectKinds(String(payload.question ?? '') + ' ' + JSON.stringify(payload.submission ?? '') + ' ' + String(payload.answer ?? '')).length) {
    return { status: 'sensitive', ms: 0 }
  }
  let result: 'ok' | 'timeout' | 'error' = 'ok'
  let data: T | undefined
  try {
    data = await withTimeout(call(adapter), config.llmTimeoutSec * 1000)
  } catch (e) {
    result = (e as Error).message === '__timeout__' ? 'timeout' : 'error'
  }
  await db.exec('INSERT INTO llm_transmission (provider_key, purpose, turn_id, line_id, payload, result) VALUES (?,?,?,?,?,?)',
    [adapter.key, purpose, target.turnId ?? null, target.lineId ?? null, text, result])
  const ms = Date.now() - t0
  log('llm.transmit', { purpose, turn: target.turnId, line: target.lineId, result, ms })
  return result === 'ok' ? { status: 'ok', data: data as T, ms } : { status: result, ms }
}
