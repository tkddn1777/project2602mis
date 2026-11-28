// M10 보존 기간 경과 비식별화 (A12, T139): 이의 신고 사유(자유 입력)를 비식별 문구로 바꾼다. 점수·판정은 그대로 둔다. 쓰기 소유: appeal
import type { Db } from '../../platform/db.js'
export const ANON_NOTE = '[보존 기간 경과로 비식별 처리된 신고 사유]' // CHECK(10~500자)를 만족한다
export async function anonymizeAppealNotes(c: Db, traineeId: number): Promise<number> {
  const r = await c.exec('UPDATE appeal SET note=? WHERE filed_by=? AND note<>?', [ANON_NOTE, traineeId, ANON_NOTE])
  return r.affectedRows
}
