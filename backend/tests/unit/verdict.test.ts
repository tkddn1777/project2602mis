// T013: 단계 판정 단일 규칙 (FR-201·241·243, R2-4). 채점의 ruleCorrect 와 같은 결과여야 한다
import { describe, expect, it } from 'vitest'
import { ruleCorrect, verdictOf } from '../../src/modules/m09-feedback/feedback.service.js'

const form = JSON.stringify({ join_date: '2026-11-10', work_days: '21', prorated_amount: '2100000' })
describe('verdictOf', () => {
  it('분기: 모범 답안과 같으면 correct, 다르면 incorrect', () => {
    expect(verdictOf('branch', '일할 계산 적용', '일할 계산 적용', {})).toBe('correct')
    expect(verdictOf('branch', '일할 계산 적용', '월 전액 지급', {})).toBe('incorrect')
  })
  it('입력 폼: 쉼표·원 표기는 같은 값으로 보고, 한 칸이라도 다르면 incorrect', () => {
    expect(verdictOf('form', form, null, { join_date: '2026-11-10', work_days: '21', prorated_amount: '2,100,000원' })).toBe('correct')
    expect(verdictOf('form', form, null, { join_date: '2026-11-10', work_days: '20', prorated_amount: '2100000' })).toBe('incorrect')
  })
  it('서술 단계와 모범 답안이 없는 객관 단계는 submitted (판정하지 않음)', () => {
    expect(verdictOf('narrative', 'x', null, { answer: 'y' })).toBe('submitted')
    expect(verdictOf('branch', null, 'A', {})).toBe('submitted')
  })
  it('채점 규칙과 일치한다 (SC-203)', () => {
    const cases: [string, string, string | null, Record<string, string>][] = [
      ['branch', 'A', 'A', {}], ['branch', 'A', 'B', {}], ['form', form, null, { join_date: '2026-11-10', work_days: '21', prorated_amount: '2100000' }], ['form', form, null, {}]]
    for (const [t, m, c, i] of cases) expect(verdictOf(t, m, c, i) === 'correct').toBe(ruleCorrect(t, m, c, i).correct)
  })
})
