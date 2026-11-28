// 보존 기간 경과 비식별화 작업 (A12, T139).
// 신입사원의 마지막 배정·실습 활동 이후 RETENTION_YEARS 년이 지나면 식별 정보(이름·계정·자유 입력)를 비식별 값으로 바꾼다.
// 수료 판정·발급 이력·점수·게이트 기록은 바꾸지 않으므로 판정·집계 값은 그대로다. 각 모듈은 자기 테이블만 쓴다.
// 시계는 주입할 수 있다(시험용). 실행: 백엔드 기동 시와 하루 한 번, 또는 `npm run retention`.
import { fileURLToPath } from 'node:url'
import { db, pool, tx } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { anonymizeInputs } from '../m08-practice/retention.js'
import { anonymizeQuestions } from '../m09-feedback/retention.js'
import { anonymizeAppealNotes } from '../m10-grading/retention.js'

export const ANON_PREFIX = '비식별-'
const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`

export function cutoff(now: Date, years: number): Date {
  const c = new Date(now)
  c.setFullYear(c.getFullYear() - years)
  return c
}

// 대상: 신입사원 역할이 있고, 배정이 1건 이상이며, 마지막 활동(배정·실습 종료)이 기준 시각 이전이고, 아직 비식별 처리되지 않은 사용자
export async function dueTrainees(now: Date, years = config.retentionYears): Promise<number[]> {
  const rows = await db.rows<{ user_id: number }>(`SELECT u.user_id FROM app_user u
    JOIN user_role ur ON ur.user_id=u.user_id AND ur.role='trainee'
    WHERE u.display_name NOT LIKE ?
      AND EXISTS (SELECT 1 FROM session_assignment sa WHERE sa.trainee_id=u.user_id)
      AND GREATEST(
            (SELECT MAX(sa.assigned_at) FROM session_assignment sa WHERE sa.trainee_id=u.user_id),
            COALESCE((SELECT MAX(COALESCE(r.ended_at, r.started_at)) FROM practice_run r WHERE r.trainee_id=u.user_id), '1970-01-01')
          ) < ?`, [`${ANON_PREFIX}%`, fmt(cutoff(now, years))])
  return rows.map((r) => r.user_id)
}

export async function runRetention(now = new Date(), years = config.retentionYears) {
  const ids = await dueTrainees(now, years)
  const out = { users: 0, inputs: 0, questions: 0, appeals: 0 }
  for (const id of ids) {
    await tx(async (c) => {
      out.inputs += await anonymizeInputs(c, id)
      out.questions += await anonymizeQuestions(c, id)
      out.appeals += await anonymizeAppealNotes(c, id)
      // M01 소유: app_user (이름·계정)
      await c.exec('UPDATE app_user SET display_name=?, sso_subject=?, sso_login_id=? WHERE user_id=?', [`${ANON_PREFIX}${id}`, `anon-${id}`, `anon-${id}`, id])
    })
    out.users++
  }
  return out
}

const DAY = 24 * 60 * 60 * 1000
export function scheduleRetention() {
  const run = () => runRetention().then((r) => { if (r.users) console.log(`[retention] 비식별 처리 ${r.users}명`) }).catch((e) => console.error('[retention] 실패', (e as Error).message))
  setTimeout(run, 10_000).unref()
  setInterval(run, DAY).unref()
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runRetention().then((r) => console.log(JSON.stringify(r))).finally(() => pool.end())
}
