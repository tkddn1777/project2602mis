// C2-01~07 (T020·T035): 오답 세 줄, 질문 분리, 단계 판정, 대상 레코드, 마지막 단계 안내, 결과 기준 대비 (R2-2~6)
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { api, login, ON_TEST_DB, startRun, type Agent, type RunStep } from './p2helpers.js'
import { pool } from '../../src/platform/db.js'

describe.skipIf(!ON_TEST_DB)('2차 피드백·판정·결과 (신입사원)', () => {
  let a: Agent, runId: number, steps: RunStep[]
  const st = (n: number) => steps.find((s) => s.step_no === n)!
  beforeAll(async () => {
    a = await login('trn04')
    const r = await startRun(a, 'PAY-001')
    runId = r.runId; steps = r.steps
    expect(r.detail.canUseTestLlm).toBe(false)
  })
  afterAll(async () => { await pool.end() })

  it('C2-01·04: 오답 분기 제출 → 내 답·전문가 조문 기준·차이, 판정 incorrect, 신입사원의 llmMode 무시', async () => {
    const wrong = st(1).choices.find((c) => c.label === '월 전액 지급')!
    const r = await api(a).post(`/runs/${runId}/attempts`, { stepId: st(1).step_id, choiceId: wrong.choice_id, llmMode: 'mismatch' })
    expect(r.status).toBe(201)
    expect(r.body.verdict).toBe('incorrect')
    const f = r.body.feedback
    expect(f.outcome).toBe('matched') // mismatch 지정이 무시됨 (FR-212)
    expect(f.test_llm_mode).toBeNull()
    expect(f.my_answer).toBe('월 전액 지급')
    expect(f.criterion).toMatchObject({ source: 'expert' })
    expect(f.gap.source).toBe('expert')
    expect(f.gap.text).toContain('11-10')
    expect(f.gap.text).toContain('PAY-3.1')
    expect(f.is_correct).toBe(false)
  })
  it('C2-03: 추가 질문은 판정 없이 계산식을 답한다', async () => {
    const d = (await api(a).get(`/runs/${runId}`)).body
    const r = await api(a).post('/feedback/compose', { attemptId: d.steps[st(1).step_id].last_attempt_id, kind: 'question', question: '왜 일할 계산인가요? 계산식도 알려주세요' })
    expect(r.status).toBe(201)
    expect(r.body.is_correct).toBeNull()
    expect(r.body.answer).toMatch(/계산식/)
    expect(r.body.answer).toMatch(/21일/)
    expect(JSON.stringify(r.body)).not.toMatch(/기준에 맞게 처리했습니다/)
  })
  it('C2-02: 같은 단계를 맞히면 판정이 correct 로 바뀐다', async () => {
    const ok = st(1).choices.find((c) => c.label === '일할 계산 적용')!
    const r = await api(a).post(`/runs/${runId}/attempts`, { stepId: st(1).step_id, choiceId: ok.choice_id })
    expect(r.body.verdict).toBe('correct')
    expect(r.body.feedback.my_answer).toBeNull()
  })
  it('대상 레코드 #3, 재표시, 다른 레코드 제출 안내 (FR-251~254)', async () => {
    const d = (await api(a).get(`/runs/${runId}`)).body
    expect(d.missions[0].targetRecordNo).toBe(3)
    expect(d.recall[st(2).step_id]).toEqual(expect.arrayContaining([{ label: '성명', value: '가상인물 03' }]))
    expect(JSON.stringify(d.version)).not.toMatch(/explanation_text|criterion_summary|model_answer/) // 해설·모범 답안 미노출 (FR-225)
    const r = await api(a).post(`/runs/${runId}/attempts`, { stepId: st(2).step_id, recordNo: 1, values: { join_date: '2026-11-10', work_days: '20', prorated_amount: '2000000' } })
    expect(r.status).toBe(201)
    expect(r.body.verdict).toBe('incorrect')
    expect(r.body.feedback.my_answer).toContain('근무 일수 20')
    expect(r.body.feedback.gap.text.startsWith('문제의 대상은 레코드 #3입니다')).toBe(true)
    expect(JSON.stringify(r.body.feedback)).not.toContain('2100000') // C2-05
  })
  it('C2-06: 마지막 단계 제출 뒤 다음 행동은 최종 제출 안내', async () => {
    const r = await api(a).post(`/runs/${runId}/attempts`, { stepId: st(3).step_id, values: { answer: '식대는 비과세 처리합니다' } })
    expect(r.status).toBe(201)
    expect(r.body.verdict).toBe('submitted')
    expect(r.body.progress.complete).toBe(true)
    expect(r.body.feedback.next_action_text).toBe('최종 제출로 채점을 받으세요')
  })
  it('C2-07: 결과 화면에 수료 기준 대비와 빠진 평가 기준 항목', async () => {
    const end = await api(a).post(`/runs/${runId}/end`, { llmMode: 'fail' }) // 신입사원 지정은 무시 → 정상 평가
    expect(end.status).toBe(200)
    const g = (await api(a).get(`/mission-gradings/${end.body.gradingIds[0]}`)).body
    expect(g.criteria.pct).toBe(80)
    expect(g.rate.mission).toBe(25) // 분기 10/10 + 입력 폼 0/30 = 10/40
    expect(g.rate.verdict).toBe('unmet')
    const nar = g.lines.find((l: { step_type: string }) => l.step_type === 'narrative')
    expect(nar.line_status).toBe('scored')
    expect(nar.criteriaItemized).toBe(true)
    expect(nar.missingCriteria.length).toBeGreaterThan(0)
    expect(nar.deduction_reason).toMatch(/^빠진 기준: /)
    const branch = g.lines.find((l: { step_type: string }) => l.step_type === 'branch')
    expect(branch.score).toBe(branch.rubric_max_score) // 진행 표시 '정답' = 만점 (SC-203)
    expect(JSON.stringify(g)).not.toContain('초과분 5만 원은 과세 소득에 합산') // 모범 답안 원문 미노출
  })
})
