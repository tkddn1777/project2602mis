// M09 보존 기간 경과 비식별화 (A12, T139): 추가 질문 자유 텍스트를 지운다. 쓰기 소유: feedback_turn
import type { Db } from '../../platform/db.js'
export async function anonymizeQuestions(c: Db, traineeId: number): Promise<number> {
  const r = await c.exec(`UPDATE feedback_turn t JOIN step_attempt a ON a.attempt_id=t.attempt_id JOIN practice_run r ON r.run_id=a.run_id
    SET t.question_text='[비식별]' WHERE r.trainee_id=? AND t.question_text IS NOT NULL AND t.question_text<>'[비식별]'`, [traineeId])
  return r.affectedRows
}
