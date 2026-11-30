// C2-08 (T018): 시험 환경 한정 권한 (FR-213, R2-1). 운영 설정에서는 생기지 않고 신입사원에게는 시험 권한이 없다
import { afterEach, describe, expect, it } from 'vitest'
import { config } from '../../src/platform/config.js'
import { can, effectivePermissions, MATRIX, ROLES } from '../../src/platform/rbac.js'

const orig = config.testLlm
afterEach(() => { (config as { testLlm: boolean }).testLlm = orig })
const setTest = (v: boolean) => { (config as { testLlm: boolean }).testLlm = v }

describe('시험 환경 한정 권한', () => {
  it('시험 환경에서 admin·it 은 실습·본인 결과·시험 모드 권한을 가진다', () => {
    setTest(true)
    for (const r of ['admin', 'it'] as const) for (const p of ['practice.run', 'result.own.read', 'test.llm.mode'] as const) expect(can(r, p)).toBe(true)
  })
  it('시험용 AI 가 꺼진 설정에서는 1차 권한표와 같다', () => {
    setTest(false)
    for (const r of ROLES) expect(effectivePermissions(r)).toEqual(MATRIX[r])
  })
  it('신입사원은 어떤 설정에서도 test.llm.mode 가 없다', () => {
    for (const v of [true, false]) { setTest(v); expect(can('trainee', 'test.llm.mode')).toBe(false) }
  })
  it('시험 권한에 게이트 해제·점수 확정·강제 승인이 없다 (원칙 II)', () => {
    setTest(true)
    for (const r of ['admin', 'it'] as const) for (const p of ['expert.queue', 'completion.manage', 'scenario.author'] as const) expect(MATRIX[r].includes(p)).toBe(can(r, p))
  })
})
