// 시험용 계정 로그인 도우미 (T005). /auth/test-accounts 의 역할·직무로 계정을 고른다
import type { APIRequestContext, Page } from '@playwright/test'
export const READONLY = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.E2E_READONLY === '1' // 운영 도메인 점검: 데이터 쓰기 시나리오는 건너뛴다
export async function loginAs(page: Page, request: APIRequestContext, match: (a: { userId: number; roles: string[]; jobFamily: string | null }) => boolean, role?: string) {
  const accts = (await (await request.get('/api/v1/auth/test-accounts')).json()) as { userId: number; roles: string[]; jobFamily: string | null }[]
  const a = accts.find(match)
  if (!a) throw new Error('계정 없음')
  const r = await page.request.post('/api/v1/auth/test-login', { data: { userId: a.userId, role } })
  if (!r.ok()) throw new Error(`login ${r.status()}`)
  return a
}
export async function startPay001(page: Page) {
  const scen = (await (await page.request.get('/api/v1/runs')).json()).scenarios as { scenario_id: number; code: string }[]
  const sid = scen.find((s) => s.code === 'PAY-001')!.scenario_id
  const r = await page.request.post('/api/v1/runs', { data: { scenarioId: sid, startFresh: true } })
  return (await r.json()).runId as number
}
