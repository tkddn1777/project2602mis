// M13 요청형 게이트의 요청 기록 (T030). 쓰기 소유: work_request — 다른 모듈은 이 함수로만 요청을 남긴다
import type { Db } from '../../platform/db.js'
export async function insertAccessRequest(c: Db, eventId: number, authAttemptId: number) {
  return (await c.exec("INSERT INTO work_request (event_id, request_kind, target_role, requested_by, requester_auth_id) VALUES (?, 'access_check', 'it', NULL, ?)", [eventId, authAttemptId])).insertId
}
