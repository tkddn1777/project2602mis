// 번호 순서로 마이그레이션을 적용하고 schema_migration 에 기록한다 (R4).
// ddbm_ddl.sql 의 DELIMITER 구문은 mysql2 가 해석하지 못하므로 여기서 문장을 나눈다.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPool } from 'mysql2/promise'

const dir = dirname(fileURLToPath(import.meta.url))

export function splitStatements(sql: string): string[] {
  const out: string[] = []
  let delim = ';'
  let buf = ''
  for (const raw of sql.split('\n')) {
    const line = raw.replace(/\r$/, '')
    const m = line.match(/^\s*DELIMITER\s+(\S+)\s*$/i)
    if (m) {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
      delim = m[1]!
      continue
    }
    const stripped = line.replace(/--.*$/, '')
    if (!stripped.trim() && !buf.trim()) continue
    buf += stripped + '\n'
    if (stripped.trimEnd().endsWith(delim)) {
      const stmt = buf.trim().slice(0, -delim.length).trim()
      if (stmt) out.push(stmt)
      buf = ''
    }
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

export async function migrate(env = process.env): Promise<string[]> {
  const pool = createPool({
    host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USER,
    password: env.DB_PASSWORD, database: env.DB_NAME, multipleStatements: false
  })
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migration (version VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)'
  )
  const [rows] = await pool.query('SELECT version FROM schema_migration')
  const done = new Set((rows as { version: string }[]).map((r) => r.version))
  const applied: string[] = []
  const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()
  // MIGRATE_UNTIL=009 이면 009 까지만 적용한다(2차 보존 리허설용, data-model 002 §4)
  const until = env.MIGRATE_UNTIL ? Number(env.MIGRATE_UNTIL) : Infinity
  for (const f of files) {
    if (Number(f.split('_')[0]) > until) break
    if (done.has(f)) continue
    for (const stmt of splitStatements(readFileSync(join(dir, f), 'utf8'))) await pool.query(stmt)
    await pool.query('INSERT INTO schema_migration (version) VALUES (?)', [f])
    applied.push(f)
  }
  await pool.end()
  return applied
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  migrate().then((a) => console.log(a.length ? `applied: ${a.join(', ')}` : 'up to date'))
    .catch((e) => { console.error(e.message); process.exit(1) })
}
