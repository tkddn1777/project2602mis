// M08 보존 기간 경과 비식별화 (A12, T139): 신입사원의 실습 입력값을 비식별 값으로 바꾼다. 쓰기 소유: step_input_value
import type { Db } from '../../platform/db.js'
export const ANON_INPUT = '[비식별]'
export async function anonymizeInputs(c: Db, traineeId: number): Promise<number> {
  const r = await c.exec(`UPDATE step_input_value v JOIN step_attempt a ON a.attempt_id=v.attempt_id JOIN practice_run r ON r.run_id=a.run_id
    SET v.input_value=? WHERE r.trainee_id=? AND (v.input_value IS NULL OR v.input_value<>?)`, [ANON_INPUT, traineeId, ANON_INPUT])
  return r.affectedRows
}
