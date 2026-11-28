// M09 디지털 사수 피드백 (US1, FR-051~054, 원칙 I, T083).
// - 분석 요청에는 "연결 조문만 인용할 것" 제약을 항상 넣는다 (FR-051).
// - 인용이 1건 이상이고 모두 해당 단계 연결 조문일 때만 AI 문장을 보인다. 그 밖에는 G5 로 AI 문장 없이 조문 원문만 (FR-052).
// - 시간 초과·장애는 게이트가 아니다. 조문 원문을 보이고 다시 요청할 수 있다 (FR-053).
// 쓰기 소유: feedback_turn, feedback_citation
import { db } from '../../platform/db.js'
import { badRequest, conflict, notFound } from '../../platform/errors.js'
import type { LlmMode } from '../../adapters/llm/index.js'
import { CITE_CONSTRAINT, providerApproved, transmit } from '../m14-llm-gateway/gateway.service.js'
import { assertNoSensitive } from '../m14-llm-gateway/sensitive-check.js'
import { config } from '../../platform/config.js'
import { gateInfo, raiseGate } from '../m13-evidence/gate.service.js'
import type { AnalyzeResult } from '../../adapters/llm/index.js'

interface AttemptCtx {
  attempt_id: number; run_id: number; step_id: number; choice_id: number | null; trainee_id: number; dataset_id: number
  step_type: string; situation_text: string | null; model_answer: string | null; choice_label: string | null
}
async function attemptCtx(attemptId: number): Promise<AttemptCtx> {
  const a = await db.one<AttemptCtx>(`SELECT a.attempt_id, a.run_id, a.step_id, a.choice_id, r.trainee_id, r.dataset_id, s.step_type, s.situation_text, s.model_answer, c.label AS choice_label
    FROM step_attempt a JOIN practice_run r ON r.run_id=a.run_id JOIN scenario_step s ON s.step_id=a.step_id LEFT JOIN step_choice c ON c.choice_id=a.choice_id WHERE a.attempt_id=?`, [attemptId])
  if (!a) throw notFound('제출 시도를 찾을 수 없습니다')
  return a
}
export async function linkedClauses(stepId: number) {
  return db.rows<{ clause_id: number; clause_code: string; body: string; document: string }>(`SELECT c.clause_id, c.clause_code, c.body, d.title AS document FROM step_clause_link l
    JOIN sop_clause c ON c.clause_id=l.clause_id JOIN sop_document d ON d.doc_id=c.doc_id WHERE l.step_id=? ORDER BY c.clause_code`, [stepId])
}
export async function inputsOf(attemptId: number): Promise<Record<string, string>> {
  const r = await db.rows<{ field_key: string; input_value: string | null }>('SELECT field_key, input_value FROM step_input_value WHERE attempt_id=?', [attemptId])
  return Object.fromEntries(r.map((x) => [x.field_key, x.input_value ?? '']))
}
export const norm = (v: unknown) => String(v ?? '').replace(/[,\s원]/g, '').trim()
// 규칙 비교: 분기는 선택지, 입력 폼은 필드별 완전 일치 (A10)
export function ruleCorrect(stepType: string, modelAnswer: string | null, choiceLabel: string | null, inputs: Record<string, string>): { correct: boolean; wrongFields: string[] } {
  if (!modelAnswer) return { correct: false, wrongFields: [] }
  if (stepType === 'branch') return { correct: norm(choiceLabel) === norm(modelAnswer), wrongFields: [] }
  if (stepType === 'form') {
    let ans: Record<string, string> = {}
    try { ans = JSON.parse(modelAnswer) } catch { return { correct: false, wrongFields: [] } }
    const wrong = Object.keys(ans).filter((k) => norm(inputs[k]) !== norm(ans[k]))
    return { correct: wrong.length === 0, wrongFields: wrong }
  }
  return { correct: true, wrongFields: [] }
}
async function datasetSample(datasetId: number) {
  const vals = await db.rows<{ record_no: number; field_name: string; transformed_value: string }>('SELECT record_no, field_name, transformed_value FROM v_loaded_value WHERE dataset_id=? AND record_no<=3 ORDER BY record_no', [datasetId])
  const m = new Map<number, Record<string, string>>()
  for (const v of vals) { const r = m.get(v.record_no) ?? {}; r[v.field_name] = v.transformed_value; m.set(v.record_no, r) }
  return [...m.values()]
}

export interface TurnView {
  turn_id: number | null; turn_no: number | null; turn_kind: string; question_text: string | null
  outcome: 'matched' | 'mismatch' | 'timeout' | 'waiting' | 'unapproved' | 'disabled'
  is_correct: boolean | null; guide_text: string | null; next_action_text: string | null
  clauses: { clause_id: number; clause_code: string; body: string; document: string }[]
  gate: Awaited<ReturnType<typeof gateInfo>> | null; ms?: number
}

export async function turnView(turnId: number): Promise<TurnView> {
  const t = await db.one<{ turn_id: number; attempt_id: number; turn_no: number; turn_kind: string; question_text: string | null; outcome: TurnView['outcome']; guide_text_shown: string | null; next_action_shown: string | null; is_correct_shown: number | null }>(
    `SELECT f.turn_id, f.attempt_id, f.turn_no, f.turn_kind, t.question_text, f.outcome, f.guide_text_shown, f.next_action_shown, f.is_correct_shown
     FROM v_feedback_display f JOIN feedback_turn t ON t.turn_id=f.turn_id WHERE f.turn_id=?`, [turnId])
  if (!t) throw notFound('피드백을 찾을 수 없습니다')
  const a = await attemptCtx(t.attempt_id)
  const clauses = await linkedClauses(a.step_id)
  const matched = t.outcome === 'matched'
  return {
    turn_id: t.turn_id, turn_no: t.turn_no, turn_kind: t.turn_kind, question_text: t.question_text, outcome: t.outcome,
    // 불일치·시간 초과에서는 AI 문장을 응답에 넣지 않는다 (원칙 I, SC-004)
    is_correct: matched ? !!t.is_correct_shown : null, guide_text: matched ? t.guide_text_shown : null, next_action_text: matched ? t.next_action_shown : null,
    clauses, gate: t.outcome === 'mismatch' ? await gateInfo('G5', '인용이 없거나 연결되지 않은 조문을 인용했습니다') : null
  }
}

export async function compose(opts: { attemptId: number; userId: number; kind: 'submission' | 'question' | 'reanalysis'; question?: string; llmMode?: LlmMode }): Promise<TurnView> {
  const a = await attemptCtx(opts.attemptId)
  if (a.trainee_id !== opts.userId) throw notFound('제출 시도를 찾을 수 없습니다')
  if (await db.one('SELECT 1 FROM validation_error WHERE attempt_id=?', [a.attempt_id])) throw conflict('입력 오류가 남은 제출은 분석하지 않습니다. 입력을 고쳐 다시 제출하세요')
  if (opts.kind === 'question') {
    const q = String(opts.question ?? '').trim()
    if (q.length < 2 || q.length > 1000) throw badRequest('질문을 2~1000자로 입력하세요')
    assertNoSensitive(q) // 검출 시 저장·전송 없이 422
  }
  // 응답 전 추가 질문 잠금
  if (await db.one('SELECT 1 FROM feedback_turn WHERE attempt_id=? AND responded_at IS NULL AND timed_out=FALSE', [a.attempt_id])) throw conflict('이전 분석의 응답을 기다리는 중입니다. 응답 후 다시 질문하세요')
  const clauses = await linkedClauses(a.step_id)
  // 공급원 보안성 검토 통과 기록이 없으면 전송하지 않고 조문 원문으로 대체한다 (FR-055)
  if (!(await providerApproved())) {
    return { turn_id: null, turn_no: null, turn_kind: opts.kind, question_text: null, outcome: config.llmProvider ? 'unapproved' : 'disabled', is_correct: null, guide_text: null, next_action_text: null, clauses, gate: null }
  }
  const inputs = await inputsOf(a.attempt_id)
  const no = (await db.num('SELECT COALESCE(MAX(turn_no),0) FROM feedback_turn WHERE attempt_id=?', [a.attempt_id])) + 1
  const turnId = (await db.exec('INSERT INTO feedback_turn (attempt_id, turn_no, turn_kind, question_text) VALUES (?,?,?,?)',
    [a.attempt_id, no, opts.kind, opts.kind === 'question' ? String(opts.question).trim() : null])).insertId
  const submission = a.step_type === 'branch' ? { choice: a.choice_label ?? '' } : inputs
  const payload = {
    constraint: CITE_CONSTRAINT, stepType: a.step_type, situation: a.situation_text, submission,
    ...(opts.kind === 'question' ? { question: String(opts.question).trim() } : {}),
    clauses: clauses.map((c) => ({ id: c.clause_id, code: c.clause_code, body: c.body })),
    dataset: await datasetSample(a.dataset_id)
  }
  const oracle = { correct: ruleCorrect(a.step_type, a.model_answer, a.choice_label, inputs).correct || a.step_type === 'narrative' }
  const out = await transmit<AnalyzeResult>('feedback', { turnId }, payload, (ad) => ad.analyze(payload, { mode: opts.llmMode, oracle }))
  if (out.status === 'ok') {
    const r = out.data
    const cited = [...new Set(r.citations)]
    const existing = cited.length ? (await db.rows<{ clause_id: number }>('SELECT clause_id FROM sop_clause WHERE clause_id IN (?)', [cited])).map((x) => x.clause_id) : []
    const unknown = cited.filter((c) => !existing.includes(c))
    // 인용 원자료는 감사용으로 보존한다. 존재하지 않는 조문 번호가 섞이면 인용 전체를 무효로 보고(G5) 번호는 게이트 기록에 남긴다
    if (!unknown.length) for (const cid of cited) await db.exec('INSERT IGNORE INTO feedback_citation (turn_id, clause_id) VALUES (?,?)', [turnId, cid])
    await db.exec('UPDATE feedback_turn SET responded_at=NOW(), is_correct=?, guide_text=?, next_action_text=? WHERE turn_id=?',
      [r.isCorrect ? 1 : 0, r.isCorrect ? null : r.guide, r.nextAction, turnId])
    const final = await turnView(turnId)
    if (final.outcome === 'mismatch') {
      const linked = clauses.map((c) => c.clause_id)
      await raiseGate(db, 'G5', turnId, unknown.length ? `없는 조문 번호 인용: ${unknown.join(', ')}` : cited.length ? `연결되지 않은 조문 인용: ${cited.filter((c) => !linked.includes(c)).join(', ')}` : '인용 없음')
    }
    return { ...final, ms: out.ms }
  }
  // 시간 초과·장애·민감 패턴: AI 응답 본문 없이 기록. 게이트 아님
  await db.exec('UPDATE feedback_turn SET timed_out=TRUE WHERE turn_id=?', [turnId])
  return { ...(await turnView(turnId)), ms: out.ms }
}

export async function turnsOfAttempt(attemptId: number): Promise<TurnView[]> {
  const ids = await db.rows<{ turn_id: number }>('SELECT turn_id FROM feedback_turn WHERE attempt_id=? ORDER BY turn_no', [attemptId])
  return Promise.all(ids.map((t) => turnView(t.turn_id)))
}
