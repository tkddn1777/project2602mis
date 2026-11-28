// T140(일부): 보존 기준 시각 계산 (주입 시계). DB 비식별화 동작은 npm run retention 과 contract 시험에서 확인한다
import { describe, expect, it } from 'vitest'
import { cutoff } from '../../src/modules/m01-identity/retention.job.js'
import { ANON_NOTE } from '../../src/modules/m10-grading/retention.js'
describe('retention', () => {
  it('기준 시각은 now 에서 N년 전', () => expect(cutoff(new Date('2029-11-20T10:00:00'), 3).toISOString()).toBe(new Date('2026-11-20T10:00:00').toISOString()))
  it('이의 사유 대체 문구는 CHECK(10~500자)를 만족', () => { expect(ANON_NOTE.length).toBeGreaterThanOrEqual(10); expect(ANON_NOTE.length).toBeLessThanOrEqual(500) })
})
