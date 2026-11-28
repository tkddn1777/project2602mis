// T125: 운영 수치가 spec.md 수치 출처 기록과 일치하고 .env.example 에 출처 없는 기본값이 없음 (원칙 IV)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { config } from '../../src/platform/config.js'

const spec = readFileSync(new URL('../../../specs/001-digital-sasu-onboarding/spec.md', import.meta.url), 'utf8')
const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
const criteria = readFileSync(new URL('../../migrations/005_seed_criteria.sql', import.meta.url), 'utf8')
describe('수치 출처', () => {
  it('무동작 로그아웃 30분 (FR-007)', () => { expect(config.idleTimeoutMin).toBe(30); expect(spec).toMatch(/무동작 30분/) })
  it('보존 기간 3년 (A12)', () => { expect(config.retentionYears).toBe(3); expect(spec).toMatch(/3년/) })
  it('AI 허용 응답 30초 (A4)', () => { expect(config.llmTimeoutSec).toBe(30); expect(spec).toMatch(/30초/) })
  it('수료 기준 80% 는 출처와 함께 기록된다', () => { expect(criteria).toMatch(/SELECT 80,/); expect(spec).toMatch(/80%/) })
  it('전문가 지연 기준 3영업일 (FR-057)', () => expect(config.expertDelayBusinessDays).toBe(3))
  it('.env.example 의 수치 키는 값이 비어 있다', () => {
    for (const k of ['IDLE_TIMEOUT_MIN', 'RETENTION_YEARS', 'LLM_TIMEOUT_SEC', 'INTAKE_MAX_FILE_BYTES']) expect(example).toMatch(new RegExp(`^${k}=\\s*(#.*)?$`, 'm'))
  })
})
