// 영업일 계산 (FR-057, A24). 토·일과 등록된 공휴일을 제외한다. 순수 함수이며 시계는 인자로 주입한다 (T132).
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function isBusinessDay(d: Date, holidays: ReadonlySet<string>): boolean {
  const w = d.getDay()
  return w !== 0 && w !== 6 && !holidays.has(ymd(d))
}

// start 로부터 n 영업일 뒤의 날짜(자정 기준). start 당일은 세지 않는다.
export function addBusinessDays(start: Date, n: number, holidays: ReadonlySet<string>): Date {
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  let left = n
  while (left > 0) {
    d.setDate(d.getDate() + 1)
    if (isBusinessDay(d, holidays)) left--
  }
  return d
}

// 발생 후 n 영업일이 지났는가: 기한일(발생일 + n 영업일)의 다음 날 0시 이후면 지연
export function isOverdue(startedAt: Date, now: Date, holidays: ReadonlySet<string>, n = 3): boolean {
  const due = addBusinessDays(startedAt, n, holidays)
  const end = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1)
  return now.getTime() >= end.getTime()
}

export const toHolidaySet = (list: { holiday_date: string }[]) => new Set(list.map((h) => String(h.holiday_date).slice(0, 10)))
