import { createPool, type Pool, type PoolConnection, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise'
import { config } from './config.js'

export const pool: Pool = createPool({
  host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password,
  database: config.db.name, connectionLimit: 10, dateStrings: true, timezone: 'local'
})

// 같은 모양의 질의 도우미를 풀과 트랜잭션 연결 양쪽에 둔다
export interface Db {
  rows<T = RowDataPacket>(sql: string, params?: unknown[]): Promise<T[]>
  exec(sql: string, params?: unknown[]): Promise<ResultSetHeader>
  one<T = RowDataPacket>(sql: string, params?: unknown[]): Promise<T | undefined>
  num(sql: string, params?: unknown[]): Promise<number>
}
function wrap(q: Pool | PoolConnection): Db {
  const self: Db = {
    rows: async <T>(sql: string, params: unknown[] = []) => (await q.query(sql, params))[0] as T[],
    exec: async (sql: string, params: unknown[] = []) => (await q.query(sql, params))[0] as ResultSetHeader,
    one: async <T>(sql: string, params: unknown[] = []) => ((await q.query(sql, params))[0] as T[])[0],
    num: async (sql: string, params: unknown[] = []) => {
      const r = ((await q.query(sql, params))[0] as Record<string, unknown>[])[0]
      return Number(r ? Object.values(r)[0] ?? 0 : 0)
    }
  }
  return self
}
export const db = wrap(pool)
export const { rows, exec, one, num } = db

// 트랜잭션: 실패하면 되돌린다. 모듈의 쓰기는 이 도우미 또는 db 로만 한다.
export async function tx<T>(fn: (c: Db) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const r = await fn(wrap(conn))
    await conn.commit()
    return r
  } catch (e) {
    await conn.rollback().catch(() => undefined)
    throw e
  } finally {
    conn.release()
  }
}

export const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ')
