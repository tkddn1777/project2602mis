// 2차 계약 시험 공통 (T018·T020·T028·T035·T052). 시드가 들어간 일회용 DB(TEST_DB_NAME, 기본 sasu_p2_test)에서만 돈다.
//   준비: DB_NAME=sasu_p2_test npx tsx migrations/runner.ts && DB_NAME=sasu_p2_test npx tsx seeds/index.ts
//   실행: DB_NAME=sasu_p2_test npx vitest run tests/contract
import request from 'supertest'
import { createApp } from '../../src/app.js'
import { db } from '../../src/platform/db.js'

export const ON_TEST_DB = process.env.DB_NAME === (process.env.TEST_DB_NAME || 'sasu_p2_test')
export const app = ON_TEST_DB ? createApp() : (null as unknown as ReturnType<typeof createApp>)
export type Agent = ReturnType<typeof request.agent>
export async function login(key: string, role?: string): Promise<Agent> {
  const uid = await db.num('SELECT user_id FROM app_user WHERE sso_subject=?', [`test.${key}`])
  const a = request.agent(app)
  const r = await a.post('/api/v1/auth/test-login').send({ userId: uid, role })
  if (r.status !== 200) throw new Error(`login ${key}: ${r.status} ${JSON.stringify(r.body)}`)
  return a
}
export const api = (a: Agent) => ({
  get: (p: string) => a.get('/api/v1' + p),
  post: (p: string, b?: unknown) => a.post('/api/v1' + p).send(b as object)
})
export const scenarioIdOf = (code: string) => db.num('SELECT scenario_id FROM scenario WHERE code=?', [code])
export interface RunStep { step_id: number; step_no: number; mission_no: number; step_type: string; choices: { choice_id: number; label: string }[] }
export async function startRun(a: Agent, code: string) {
  const r = await api(a).post('/runs', { scenarioId: await scenarioIdOf(code), startFresh: true })
  if (r.status !== 201) throw new Error(`start ${code}: ${r.status} ${JSON.stringify(r.body)}`)
  const d = (await api(a).get(`/runs/${r.body.runId}`)).body
  const steps: RunStep[] = d.version.missions.flatMap((m: { steps: RunStep[] }) => m.steps)
  return { runId: r.body.runId as number, start: r.body, detail: d, steps }
}
