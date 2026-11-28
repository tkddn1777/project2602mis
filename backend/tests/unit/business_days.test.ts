// T132: 영업일 계산 (FR-057, A24). 토·일과 등록된 공휴일 제외, 시계 주입
import { describe, expect, it } from 'vitest'
import { addBusinessDays, isBusinessDay, isOverdue, toHolidaySet } from '../../src/platform/business-days.js'

const d = (s: string) => new Date(s)
const none = new Set<string>()
describe('addBusinessDays', () => {
  it('금요일 발생 후 1영업일은 월요일, 2영업일은 화요일', () => {
    expect(addBusinessDays(d('2026-11-20T15:00:00'), 1, none).getDay()).toBe(1)
    expect(addBusinessDays(d('2026-11-20T15:00:00'), 2, none).toDateString()).toBe(d('2026-11-24T00:00:00').toDateString())
  })
  it('공휴일이 낀 주는 그 날을 건너뛴다', () => {
    const h = toHolidaySet([{ holiday_date: '2026-11-23' }])
    expect(addBusinessDays(d('2026-11-20T09:00:00'), 1, h).toDateString()).toBe(d('2026-11-24T00:00:00').toDateString())
  })
  it('공휴일 목록이 비어 있으면 주말만 제외', () => {
    expect(isBusinessDay(d('2026-11-21T12:00:00'), none)).toBe(false)
    expect(isBusinessDay(d('2026-11-23T12:00:00'), none)).toBe(true)
  })
})
describe('isOverdue (3영업일)', () => {
  const start = d('2026-11-20T10:00:00') // 금 → 기한 수(11-25), 목 0시부터 지연
  it('기한일 당일까지는 지연 아님', () => expect(isOverdue(start, d('2026-11-25T23:59:00'), none, 3)).toBe(false))
  it('기한 다음 날 0시부터 지연', () => expect(isOverdue(start, d('2026-11-26T00:00:00'), none, 3)).toBe(true))
  it('공휴일이 있으면 하루 늦춰진다', () => {
    const h = toHolidaySet([{ holiday_date: '2026-11-24' }])
    expect(isOverdue(start, d('2026-11-26T09:00:00'), h, 3)).toBe(false)
    expect(isOverdue(start, d('2026-11-27T00:00:00'), h, 3)).toBe(true)
  })
})
