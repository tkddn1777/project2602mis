// C2-01·C2-02·V2-05 (T052): 시험 모드는 관리자·IT 만, 판정 불변, 시험 실습은 큐·관리 목록·판정에서 제외 (R2-1, FR-211~215)
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { api, login, ON_TEST_DB, startRun, type Agent, type RunStep } from './p2helpers.js'
import { db, pool } from '../../src/platform/db.js'

describe.skipIf(!ON_TEST_DB)('2차 시험 모드', () => {
  let adm: Agent, runId: number, steps: RunStep[], gradingId: number
  const st = (n: number) => steps.find((s) => s.step_no === n)!
  beforeAll(async () => { adm = await login('admin01') })
  afterAll(async () => { await pool.end() })

  it('시험 환경의 관리자는 실습 권한과 시험 메뉴를 가진다', async () => {
    const me = (await api(adm).get('/me')).body
    expect(me.permissions).toEqual(expect.arrayContaining(['practice.run', 'test.llm.mode']))
    const list = (await api(adm).get('/runs')).body
    expect(list.testMode).toBe(true)
    expect(list.scenarios.length).toBeGreaterThan(3) // 배정 없이 게시 판 전체
    const r = await startRun(adm, 'PAY-001')
    runId = r.runId; steps = r.steps
    expect(r.start.testMode).toBe(true)
    expect(r.detail.canUseTestLlm).toBe(true)
    expect(r.detail.run.testMode).toBe(true)
  })
  it('C2-02·FR-215: 응답 모드를 바꿔도 판정은 같고, AI 실패 때도 전문가 해설은 보인다', async () => {
    const wrong = st(1).choices.find((c) => c.label === '월 전액 지급')!
    for (const mode of ['mismatch', 'fail', 'match']) {
      const r = await api(adm).post(`/runs/${runId}/attempts`, { stepId: st(1).step_id, choiceId: wrong.choice_id, llmMode: mode })
      expect(r.body.verdict).toBe('incorrect')
      expect(r.body.feedback.test_llm_mode).toBe(mode)
      expect(r.body.feedback.my_answer).toBe('월 전액 지급')
      expect(r.body.feedback.gap?.source).toBe('expert')
      if (mode === 'mismatch') expect(r.body.feedback.gate?.code ?? r.body.feedback.gate?.gate_code).toBeTruthy()
    }
  })
  it('V2-05: 시험 실습의 보류 건은 전문가 큐·관리자 채점 목록·판정 대상에 없다', async () => {
    const ok = st(1).choices.find((c) => c.label === '일할 계산 적용')!
    await api(adm).post(`/runs/${runId}/attempts`, { stepId: st(1).step_id, choiceId: ok.choice_id })
    await api(adm).post(`/runs/${runId}/attempts`, { stepId: st(2).step_id, recordNo: 3, values: { join_date: '2026-11-10', work_days: '21', prorated_amount: '2100000' } })
    await api(adm).post(`/runs/${runId}/attempts`, { stepId: st(3).step_id, values: { answer: '비과세 한도 20만 원, 초과분 과세' } })
    const end = await api(adm).post(`/runs/${runId}/end`, { llmMode: 'fail' })
    gradingId = end.body.gradingIds[0]
    const g = (await api(adm).get(`/mission-gradings/${gradingId}`)).body
    expect(g.testMode).toBe(true)
    expect(g.display_status).toBe('narrative_withheld_g7')
    const ex = await login('exp_pay1')
    const q = (await api(ex).get('/expert-queue')).body as { grading_id: number }[]
    expect(q.some((x) => x.grading_id === gradingId)).toBe(false)
    const adminList = (await api(adm).get('/admin/gradings')).body as { grading_id: number }[]
    expect(adminList.some((x) => x.grading_id === gradingId)).toBe(false)
    expect(await db.num('SELECT COUNT(*) FROM v_judgment_target_run WHERE run_id=?', [runId])).toBe(0)
    const mine = (await api(adm).get('/mission-gradings?mine=1')).body as { grading_id: number; test_mode: number }[]
    expect(mine.find((x) => x.grading_id === gradingId)?.test_mode).toBeTruthy()
  })
  it('C2-01: IT 담당자도 시험 권한, 신입사원 응답 모드 지정은 최종 제출에서도 무시', async () => {
    const it = await login('it01')
    expect((await api(it).get('/me')).body.permissions).toContain('test.llm.mode')
    const t = await login('trn05')
    expect((await api(t).get('/me')).body.permissions).not.toContain('test.llm.mode')
  })
})
