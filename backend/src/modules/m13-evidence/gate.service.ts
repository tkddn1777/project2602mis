// M13 게이트 단일 지점 (R8, FR-041~044, T029).
// - 차단 판단은 v_gate_judgment 기준, 게이트 이벤트는 발생·해제 시 사유를 보존한다.
// - 해제는 각 게이트의 정당한 해소 행위(재변환 통과, 보안성 검토 통과, 전문가 확정 등)의 결과로만 일어난다.
//   해제만 하는 API 는 외부에 두지 않는다 (원칙 II, FR-043).
import { db, type Db } from '../../platform/db.js'
import { HttpError } from '../../platform/errors.js'

export type GateCode = 'G0' | 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8' | 'G9'
export const GATE_SUBJECT: Record<GateCode, string> = {
  G0: 'transform_run', G1: 'intake_batch', G2: 'scenario_version', G3: 'auth_attempt', G4: 'step_attempt',
  G5: 'feedback_turn', G6: 'mission_grading', G7: 'grading_line', G8: 'completion_judgment', G9: 'certificate_issue'
}
// 해제 주체와 다음 행동 (SD_01 §9, SD_02 §11). 표준 문구는 gate_def 에서 읽는다.
export const GATE_META: Record<GateCode, { releaser: string; next: string }> = {
  G0: { releaser: 'IT 담당자 본인 (처리 방식 재선택 후 재변환)', next: '잔존 위치의 항목 처리 방식을 바꾸고 다시 변환한 뒤 점검하세요.' },
  G1: { releaser: '보안 담당자 (보안성 검토 결과 입력)', next: '보안 담당자에게 재검토를 요청하세요. 요청은 보안 담당자의 작업 목록에 올라갑니다.' },
  G2: { releaser: '현업 전문가 본인 (조문 연결)', next: '표시된 단계에 SOP 조문을 연결한 뒤 다시 게시하세요.' },
  G3: { releaser: '본인 재인증 / 계정 문제는 IT 담당자', next: '다시 인증하거나 IT 부서에 접근 권한 확인을 요청하세요.' },
  G4: { releaser: '신입사원 본인 (입력 수정)', next: '표시된 칸을 고친 뒤 다시 제출하세요.' },
  G5: { releaser: '해제 대상 없음 (이번 응답만 대체)', next: '연결 조문 원문을 확인하고, 필요하면 다시 분석을 요청하세요.' },
  G6: { releaser: '현업 전문가 (Rubric 등록)', next: '실습은 종료하거나 재실습할 수 있습니다. 관리자가 전문가에게 Rubric 등록을 요청합니다.' },
  G7: { releaser: '담당 직무 현업 전문가 (점수 확정)', next: '전문가 확정을 기다리세요. 객관 항목 점수는 그대로 유효합니다.' },
  G8: { releaser: 'HR 담당자 (추가 실습 요청 후 재판정)', next: '미충족 항목을 보완하도록 추가 실습을 요청한 뒤 재판정하세요.' },
  G9: { releaser: 'HR 담당자 (발급 재시도)', next: '발급을 다시 시도하세요. 이미 발급된 건은 중복 발급되지 않습니다.' }
}

interface GateDef { gate_code: GateCode; gate_name: string; release_type: string; standard_message: string }
let defs: Map<GateCode, GateDef> | null = null
export async function gateDefs(): Promise<Map<GateCode, GateDef>> {
  if (!defs) defs = new Map((await db.rows<GateDef>('SELECT gate_code, gate_name, release_type, standard_message FROM gate_def')).map((d) => [d.gate_code, d]))
  return defs
}

export async function gateInfo(code: GateCode, detail?: string | null, extra: Record<string, unknown> = {}) {
  const d = (await gateDefs()).get(code)
  return {
    gate_code: code, gate_name: d?.gate_name ?? code, release_type: d?.release_type ?? '',
    standard_message: d?.standard_message ?? '', releaser: GATE_META[code].releaser, next_action: GATE_META[code].next,
    detail: detail ?? null, ...extra
  }
}
// 409 GateBlock 응답
export async function gateBlock(code: GateCode, detail?: string | null, extra: Record<string, unknown> = {}) {
  const g = await gateInfo(code, detail, extra)
  return new HttpError(409, 'gate_blocked', g.standard_message, g)
}

// 열린 이벤트가 있으면 그것을, 없으면 새로 기록한다 (uq_ge_open 이 열린 이벤트 1건을 강제)
export async function raiseGate(c: Db, code: GateCode, subjectId: number, detail: string | null): Promise<number> {
  const open = await c.one<{ event_id: number }>('SELECT event_id FROM gate_event WHERE gate_code=? AND subject_type=? AND subject_id=? AND cleared_at IS NULL', [code, GATE_SUBJECT[code], subjectId])
  if (open) return open.event_id
  const r = await c.exec('INSERT INTO gate_event (gate_code, subject_type, subject_id, detail) VALUES (?,?,?,?)', [code, GATE_SUBJECT[code], subjectId, detail])
  return r.insertId
}
// 해소 행위의 결과로만 호출한다. 해제 사유(detail)는 발생 기록에 그대로 남는다 (FR-044)
export async function clearGate(c: Db, code: GateCode, subjectId: number, by: number | null) {
  await c.exec('UPDATE gate_event SET cleared_at=NOW(), cleared_by=? WHERE gate_code=? AND subject_type=? AND subject_id=? AND cleared_at IS NULL', [by, code, GATE_SUBJECT[code], subjectId])
}

// 대상의 현재 차단 (읽기 전용)
export async function currentBlocks(subjectType: string, subjectId: number) {
  return db.rows<{ gate_code: GateCode }>('SELECT gate_code FROM v_gate_judgment WHERE subject_type=? AND subject_id=?', [subjectType, subjectId])
}
