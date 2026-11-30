// M09 디지털 사수 피드백 (US1, FR-051~054, 원칙 I, T083).
// - 분석 요청에는 "연결 조문만 인용할 것" 제약을 항상 넣는다 (FR-051).
// - 인용이 1건 이상이고 모두 해당 단계 연결 조문일 때만 AI 문장을 보인다. 그 밖에는 G5 로 AI 문장 없이 조문 원문만 (FR-052).
// - 시간 초과·장애는 게이트가 아니다. 조문 원문을 보이고 다시 요청할 수 있다 (FR-053).
// 쓰기 소유: feedback_turn, feedback_citation
import { db } from '../../platform/db.js'
import { badRequest, conflict, notFound } from '../../platform/errors.js'
import type { LlmMode } from '../../adapters/llm/index.js'
import { CITE_CONSTRAINT, QUESTION_CONSTRAINT, SUBMISSION_CONSTRAINT, providerApproved, transmit } from '../m14-llm-gateway/gateway.service.js'
import { assertNoSensitive } from '../m14-llm-gateway/sensitive-check.js'
import { config } from '../../platform/config.js'
import { gateInfo, raiseGate } from '../m13-evidence/gate.service.js'
import type { AnalyzeResult } from '../../adapters/llm/index.js'

interface AttemptCtx {
  attempt_id: number; run_id: number; step_id: number; choice_id: number | null; trainee_id: number; dataset_id: number
  step_type: string; situation_text: string | null; model_answer: string | null; choice_label: string | null
  record_no: number | null; clone_screen_key: string | null; criterion_summary: string | null; choice_explanation: string | null
  target_record_no: number | null; version_id: number
}
async function attemptCtx(attemptId: number): Promise<AttemptCtx> {
  const a = await db.one<AttemptCtx>(`SELECT a.attempt_id, a.run_id, a.step_id, a.choice_id, r.trainee_id, r.dataset_id, s.step_type, s.situation_text, s.model_answer, c.label AS choice_label,
      a.record_no, s.clone_screen_key, s.criterion_summary, c.explanation_text AS choice_explanation, m.target_record_no, m.version_id
    FROM step_attempt a JOIN practice_run r ON r.run_id=a.run_id JOIN scenario_step s ON s.step_id=a.step_id JOIN scenario_mission m ON m.mission_id=s.mission_id
    LEFT JOIN step_choice c ON c.choice_id=a.choice_id WHERE a.attempt_id=?`, [attemptId])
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
// ── 2차 판정 단일 지점 (FR-201, P2-R1) ─────────────────────────
// 분기·입력 폼의 정답·오답은 채점과 같은 규칙(ruleCorrect)으로만 정한다. AI 응답의 판단은 쓰지 않는다.
export type Verdict = 'correct' | 'incorrect' | 'submitted' | 'none'
export function verdictOf(stepType: string, modelAnswer: string | null | undefined, choiceLabel: string | null, inputs: Record<string, string>): Exclude<Verdict, 'none'> {
  if (stepType === 'narrative' || !modelAnswer) return 'submitted'
  return ruleCorrect(stepType, modelAnswer, choiceLabel, inputs).correct ? 'correct' : 'incorrect'
}
// 단계별 최신 정상 제출(위반 없는 시도). 채점(M10 pathAttempts)도 이 함수를 쓴다
export async function latestNormalAttempts(runId: number): Promise<Map<number, { attempt_id: number; choice_id: number | null }>> {
  const r = await db.rows<{ step_id: number; attempt_id: number; choice_id: number | null }>(`SELECT a.step_id, a.attempt_id, a.choice_id FROM step_attempt a
    WHERE a.run_id=? AND NOT EXISTS (SELECT 1 FROM validation_error e WHERE e.attempt_id=a.attempt_id)
      AND a.attempt_id = (SELECT MAX(b.attempt_id) FROM step_attempt b WHERE b.run_id=a.run_id AND b.step_id=a.step_id
                          AND NOT EXISTS (SELECT 1 FROM validation_error e2 WHERE e2.attempt_id=b.attempt_id))`, [runId])
  return new Map(r.map((x) => [x.step_id, { attempt_id: x.attempt_id, choice_id: x.choice_id }]))
}
export async function attemptVerdict(attemptId: number): Promise<Exclude<Verdict, 'none'>> {
  const a = await attemptCtx(attemptId)
  return verdictOf(a.step_type, a.model_answer, a.choice_label, await inputsOf(a.attempt_id))
}
export async function runVerdicts(runId: number): Promise<Record<number, Verdict>> {
  const out: Record<number, Verdict> = {}
  for (const [stepId, at] of await latestNormalAttempts(runId)) out[stepId] = await attemptVerdict(at.attempt_id)
  return out
}

// ── 2차 오답 세 줄 (FR-221~227, P2-R2·R3) ──────────────────────
// '내 답'은 제출 사실. '조문 기준'·'차이'는 전문가 저작(연결 조문 번호 검증됨)을 먼저, 없으면 AI 값을 쓴다.
export interface Lines { myAnswer: string | null; criterion: { text: string; source: 'expert' | 'ai' } | null; gap: { text: string; source: 'expert' | 'ai' } | null }
async function fieldLabels(versionId: number, screenKey: string | null) {
  if (!screenKey) return new Map<string, string>()
  return new Map((await db.rows<{ field_key: string; label: string }>('SELECT field_key, label FROM clone_field WHERE version_id=? AND screen_key=?', [versionId, screenKey])).map((f) => [f.field_key, f.label]))
}
export async function buildLines(a: AttemptCtx, inputs: Record<string, string>, ai?: { criterion?: string | null; gap?: string | null }): Promise<Lines | null> {
  if (verdictOf(a.step_type, a.model_answer, a.choice_label, inputs) !== 'incorrect') return null
  let myAnswer: string | null = null
  let expertGap: string | null = null
  if (a.step_type === 'branch') {
    myAnswer = a.choice_label
    expertGap = a.choice_explanation
  } else {
    const wrong = ruleCorrect(a.step_type, a.model_answer, a.choice_label, inputs).wrongFields
    const labels = await fieldLabels(a.version_id, a.clone_screen_key)
    myAnswer = wrong.map((k) => `${labels.get(k) ?? k} ${inputs[k] ? inputs[k] : '(빈 값)'}`).join(', ') || null
    const ex = wrong.length ? await db.rows<{ field_key: string; explanation_text: string }>('SELECT field_key, explanation_text FROM step_field_explanation WHERE step_id=? AND field_key IN (?)', [a.step_id, wrong]) : []
    expertGap = ex.length ? wrong.map((k) => ex.find((e) => e.field_key === k)?.explanation_text).filter(Boolean).join(' ') : null
  }
  const recordNote = a.step_type === 'form' && a.target_record_no && a.record_no && a.record_no !== a.target_record_no ? `문제의 대상은 레코드 #${a.target_record_no}입니다. ` : ''
  const criterion = a.criterion_summary ? { text: a.criterion_summary, source: 'expert' as const } : ai?.criterion ? { text: ai.criterion, source: 'ai' as const } : null
  const gapText = expertGap ?? ai?.gap ?? null
  const gap = gapText ? { text: recordNote + gapText, source: (expertGap ? 'expert' : 'ai') as 'expert' | 'ai' }
    : recordNote ? { text: recordNote.trim(), source: 'expert' as const } : null
  return { myAnswer, criterion, gap }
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
  // 2차: 세 줄·출처·질문 답변. legacy 는 2차 이전 턴(1차 방식 표시)
  my_answer: string | null; criterion: Lines['criterion']; gap: Lines['gap']; answer: string | null
  test_llm_mode: string | null; legacy: boolean
  clauses: { clause_id: number; clause_code: string; body: string; document: string }[]
  gate: Awaited<ReturnType<typeof gateInfo>> | null; ms?: number
}

export async function turnView(turnId: number): Promise<TurnView> {
  const t = await db.one<{ turn_id: number; attempt_id: number; turn_no: number; turn_kind: string; question_text: string | null; outcome: TurnView['outcome']; guide_text_shown: string | null; next_action_shown: string | null
    my_answer_shown: string | null; criterion_shown: string | null; criterion_source_shown: 'expert' | 'ai' | null; gap_shown: string | null; gap_source_shown: 'expert' | 'ai' | null; answer_shown: string | null; test_llm_mode: string | null; legacy: number }>(
    `SELECT f.turn_id, f.attempt_id, f.turn_no, f.turn_kind, t.question_text, f.outcome, f.guide_text_shown, f.next_action_shown,
            f.my_answer_shown, f.criterion_shown, f.criterion_source_shown, f.gap_shown, f.gap_source_shown, f.answer_shown, f.test_llm_mode, f.legacy
     FROM v_feedback_display f JOIN feedback_turn t ON t.turn_id=f.turn_id WHERE f.turn_id=?`, [turnId])
  if (!t) throw notFound('피드백을 찾을 수 없습니다')
  const a = await attemptCtx(t.attempt_id)
  const clauses = await linkedClauses(a.step_id)
  const matched = t.outcome === 'matched'
  const legacy = !!t.legacy
  // 판정은 규칙으로(FR-201). 추가 질문·재분석 턴에는 판정을 싣지 않는다(FR-231)
  const v = t.turn_kind === 'submission' ? verdictOf(a.step_type, a.model_answer, a.choice_label, await inputsOf(a.attempt_id)) : null
  return {
    turn_id: t.turn_id, turn_no: t.turn_no, turn_kind: t.turn_kind, question_text: t.question_text, outcome: t.outcome,
    is_correct: v === 'correct' ? true : v === 'incorrect' ? false : null,
    // 불일치·시간 초과에서는 AI 문장을 응답에 넣지 않는다 (원칙 I, SC-004). 2차 턴은 세 줄로 대신하므로 guide 를 비운다
    guide_text: matched && legacy ? t.guide_text_shown : null,
    next_action_text: matched && t.turn_kind === 'submission' ? t.next_action_shown : null,
    my_answer: t.my_answer_shown,
    criterion: t.criterion_shown ? { text: t.criterion_shown, source: t.criterion_source_shown! } : null,
    gap: t.gap_shown ? { text: t.gap_shown, source: t.gap_source_shown! } : null,
    answer: t.answer_shown, test_llm_mode: t.test_llm_mode, legacy,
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
  const inputs = await inputsOf(a.attempt_id)
  if (!(await providerApproved())) {
    // AI 를 쓰지 못해도 '내 답'과 전문가 저작 줄은 보인다 (FR-224, P2-R3). 기록 없이 응답만
    const ln = opts.kind === 'submission' ? await buildLines(a, inputs) : null
    const v = opts.kind === 'submission' ? verdictOf(a.step_type, a.model_answer, a.choice_label, inputs) : null
    return { turn_id: null, turn_no: null, turn_kind: opts.kind, question_text: null, outcome: config.llmProvider ? 'unapproved' : 'disabled',
      is_correct: v === 'correct' ? true : v === 'incorrect' ? false : null, guide_text: null, next_action_text: null,
      my_answer: ln?.myAnswer ?? null, criterion: ln?.criterion?.source === 'expert' ? ln.criterion : null, gap: ln?.gap?.source === 'expert' ? ln.gap : null,
      answer: null, test_llm_mode: opts.llmMode ?? null, legacy: false, clauses, gate: null }
  }
  const no = (await db.num('SELECT COALESCE(MAX(turn_no),0) FROM feedback_turn WHERE attempt_id=?', [a.attempt_id])) + 1
  const turnId = (await db.exec('INSERT INTO feedback_turn (attempt_id, turn_no, turn_kind, question_text, test_llm_mode) VALUES (?,?,?,?,?)',
    [a.attempt_id, no, opts.kind, opts.kind === 'question' ? String(opts.question).trim() : null, opts.llmMode ?? null])).insertId
  // 오답이면 '내 답'과 전문가 줄을 AI 응답과 무관하게 먼저 남긴다
  const pre = opts.kind === 'submission' ? await buildLines(a, inputs) : null
  if (pre) await saveLines(turnId, pre)
  const submission = a.step_type === 'branch' ? { choice: a.choice_label ?? '' } : inputs
  const payload = {
    constraint: `${CITE_CONSTRAINT} ${opts.kind === 'question' ? QUESTION_CONSTRAINT : SUBMISSION_CONSTRAINT}`, stepType: a.step_type, situation: a.situation_text, submission,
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
    if (opts.kind === 'question') {
      // 질문 턴: 판정 없음(is_correct NULL), 답변만 (FR-231·232)
      await db.exec('UPDATE feedback_turn SET responded_at=NOW(), is_correct=NULL, answer_text=? WHERE turn_id=?', [r.answer ?? r.gap ?? r.guide ?? null, turnId])
    } else {
      // AI 의 isCorrect 는 감사용 원자료로만 저장하고 화면 판정은 규칙으로 한다 (FR-201)
      await db.exec('UPDATE feedback_turn SET responded_at=NOW(), is_correct=?, guide_text=?, next_action_text=? WHERE turn_id=?',
        [r.isCorrect == null ? null : r.isCorrect ? 1 : 0, r.isCorrect ? null : (r.gap ?? r.guide ?? null), r.nextAction, turnId])
      const ln = await buildLines(a, inputs, { criterion: r.criterion, gap: r.gap ?? r.guide })
      if (ln) await saveLines(turnId, ln)
    }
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

async function saveLines(turnId: number, l: Lines) {
  await db.exec('UPDATE feedback_turn SET my_answer_text=?, criterion_text=?, criterion_source=?, gap_text=?, gap_source=? WHERE turn_id=?',
    [l.myAnswer, l.criterion?.text ?? null, l.criterion?.source ?? null, l.gap?.text ?? null, l.gap?.source ?? null, turnId])
}

export async function turnsOfAttempt(attemptId: number): Promise<TurnView[]> {
  const ids = await db.rows<{ turn_id: number }>('SELECT turn_id FROM feedback_turn WHERE attempt_id=? ORDER BY turn_no', [attemptId])
  return Promise.all(ids.map((t) => turnView(t.turn_id)))
}
