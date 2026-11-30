// 스키마 시험 도우미 (2차 T003, 1차 T016). 일회용 DB 에 001~ 마이그레이션을 적용하고 SQL 거부를 단언한다.
// 대상 DB 이름은 SCHEMA_TEST_DB_NAME(기본 sasu_p2_schema). 계약 시험 DB(sasu_p2_test)·운영 DB 와 같으면 시작하지 않는다. 접속 계정은 .env 의 DB_USER.
import { createPool, type Pool } from 'mysql2/promise'
import { expect } from 'vitest'
import { migrate } from '../../migrations/runner.js'

export const TEST_DB = process.env.SCHEMA_TEST_DB_NAME || 'sasu_p2_schema'
export async function freshDb(opts: { until?: number } = {}): Promise<Pool> {
  if (TEST_DB === process.env.DB_NAME || TEST_DB === (process.env.TEST_DB_NAME || 'sasu_p2_test')) throw new Error('스키마 시험 DB 가 운영·계약 시험 DB 와 같습니다')
  const base = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD }
  const admin = createPool(base)
  await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``)
  await admin.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await admin.end()
  await migrate({ ...process.env, DB_NAME: TEST_DB, ...(opts.until ? { MIGRATE_UNTIL: String(opts.until) } : {}) })
  return createPool({ ...base, database: TEST_DB, decimalNumbers: true })
}
export async function rejects(p: Pool, sql: string, args: unknown[], pattern: RegExp) {
  let msg = ''
  try { await p.query(sql, args) } catch (e) { msg = (e as Error).message }
  expect(msg, `거부되어야 함: ${sql}`).toMatch(pattern)
}
export const ins = async (p: Pool, table: string, o: Record<string, unknown>) => {
  const k = Object.keys(o)
  const [r] = await p.query(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, k.map((x) => o[x]))
  return (r as { insertId: number }).insertId
}
