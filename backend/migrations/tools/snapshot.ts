// 2차 배포 보존 점검 (T004, data-model 002 §4.2). 조회만 한다(Q6 은 트랜잭션 안에서 시도 후 ROLLBACK).
//   npx tsx --env-file=../.env migrations/tools/snapshot.ts --out ../backups/pre-002.json
//   npx tsx --env-file=../.env migrations/tools/snapshot.ts --compare ../backups/pre-002.json
// 접속 값은 환경 변수(.env)에서만 읽는다. 결과 파일에는 행 수와 집계 값만 담고 개인 식별 값은 담지 않는다.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createPool, type Pool } from 'mysql2/promise'

const NEW_TABLES = ['step_field_explanation', 'step_recall_field', 'rubric_criterion', 'grading_missing_criterion', 'resolution_missing_criterion']
const VIEWS: Record<string, string> = {
  v_objective_rate: 'SELECT assignment_id, scenario_id, run_id, obtained, possible, rate_pct FROM v_objective_rate ORDER BY assignment_id, scenario_id, run_id',
  v_grading_status: 'SELECT grading_id, run_id, grading_status, display_status, appeal_pending, expert_confirmed FROM v_grading_status ORDER BY grading_id',
  v_judgment_target_run: 'SELECT assignment_id, scenario_id, run_id FROM v_judgment_target_run ORDER BY assignment_id, scenario_id, run_id',
  v_expert_queue: 'SELECT item_kind, item_id FROM v_expert_queue ORDER BY item_kind, item_id'
}
interface Snap { takenAt: string; tables: Record<string, number>; views: Record<string, unknown[]> }

function pool(env = process.env): Pool {
  return createPool({ host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME, decimalNumbers: true })
}
async function q<T>(p: Pool, sql: string, args: unknown[] = []): Promise<T[]> { const [r] = await p.query(sql, args); return r as T[] }

export async function take(p: Pool): Promise<Snap> {
  const names = (await q<{ t: string }>(p, "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type='BASE TABLE' ORDER BY table_name")).map((x) => x.t)
  const tables: Record<string, number> = {}
  for (const t of names) tables[t] = Number((await q<{ n: number }>(p, `SELECT COUNT(*) AS n FROM \`${t}\``))[0]!.n)
  const views: Record<string, unknown[]> = {}
  for (const [k, sql] of Object.entries(VIEWS)) views[k] = await q(p, sql)
  return { takenAt: new Date().toISOString(), tables, views }
}

export async function compare(p: Pool, before: Snap): Promise<{ id: string; ok: boolean; detail: string }[]> {
  const now = await take(p)
  const out: { id: string; ok: boolean; detail: string }[] = []
  const diffT = Object.entries(before.tables).filter(([t, n]) => t !== 'schema_migration' && now.tables[t] !== n)
  out.push({ id: 'Q2', ok: !diffT.length, detail: diffT.length ? diffT.map(([t, n]) => `${t}: ${n} → ${now.tables[t]}`).join(', ') : `기존 테이블 ${Object.keys(before.tables).length}개 행 수 동일` })
  const diffV = Object.keys(VIEWS).filter((k) => JSON.stringify(before.views[k]) !== JSON.stringify(now.views[k]))
  out.push({ id: 'Q3', ok: !diffV.length, detail: diffV.length ? `달라진 뷰: ${diffV.join(', ')}` : `뷰 ${Object.keys(VIEWS).length}개 결과 동일` })
  const tm = Number((await q<{ n: number }>(p, 'SELECT COUNT(*) AS n FROM practice_run WHERE test_mode = TRUE'))[0]!.n)
  const nt = NEW_TABLES.map((t) => [t, now.tables[t] ?? -1] as const).filter(([, n]) => n !== 0)
  out.push({ id: 'Q4', ok: tm === 0 && !nt.length, detail: `test_mode=TRUE ${tm}건, 새 테이블 비어 있지 않음: ${nt.map(([t, n]) => `${t}=${n}`).join(', ') || '없음'}` })
  const mism = await q<{ run_id: number }>(p, `SELECT o.run_id FROM v_objective_rate o JOIN v_run_objective_rate r ON r.run_id = o.run_id WHERE NOT (o.rate_pct <=> r.rate_pct)`)
  out.push({ id: 'Q5', ok: !mism.length, detail: mism.length ? `득점률 불일치 실습: ${mism.map((m) => m.run_id).join(', ')}` : '배정 실습의 실습 단위 득점률 = 판정 득점률' })
  const c = await p.getConnection()
  let q6 = { ok: false, detail: '게시 판 미션이 없어 시험하지 못함' }
  try {
    const [m] = await c.query("SELECT m.mission_id FROM scenario_mission m JOIN scenario_version v ON v.version_id=m.version_id WHERE v.status='published' LIMIT 1")
    const mid = (m as { mission_id: number }[])[0]?.mission_id
    if (mid) {
      await c.beginTransaction()
      try { await c.query('UPDATE scenario_mission SET target_record_no=1 WHERE mission_id=?', [mid]); q6 = { ok: false, detail: '게시 판 수정이 거부되지 않음' } }
      catch (e) { q6 = { ok: /immutable/.test((e as Error).message), detail: `거부됨: ${(e as Error).message}` } }
      await c.rollback()
    }
  } finally { c.release() }
  out.push({ id: 'Q6', ...q6 })
  return out
}

async function main() {
  const a = process.argv
  const p = pool()
  try {
    if (a.includes('--out')) {
      const f = a[a.indexOf('--out') + 1]!
      mkdirSync(dirname(f), { recursive: true })
      const s = await take(p)
      writeFileSync(f, JSON.stringify(s, null, 1))
      console.log(`snapshot: ${Object.keys(s.tables).length} tables → ${f}`)
    } else if (a.includes('--compare')) {
      const r = await compare(p, JSON.parse(readFileSync(a[a.indexOf('--compare') + 1]!, 'utf8')))
      for (const x of r) console.log(`${x.ok ? 'PASS' : 'FAIL'} ${x.id} ${x.detail}`)
      if (r.some((x) => !x.ok)) process.exitCode = 1
    } else console.log('usage: snapshot.ts --out <file> | --compare <file>')
  } finally { await p.end() }
}
if (process.argv[1]?.endsWith('snapshot.ts')) main().catch((e) => { console.error(e.message); process.exit(1) })
