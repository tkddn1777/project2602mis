// 민감 항목 식별과 민감 구분 분류 (T050). 값은 돌려주지 않고 항목별 종류만 돌려준다.
import { detectKinds, PATTERNS } from '../../platform/sensitive-patterns.js'

const NAME_HINT: [RegExp, string][] = [
  [/name|성명|이름/i, 'personal'], [/resident|주민/i, 'resident_no'], [/phone|tel|전화/i, 'phone'],
  [/account|계좌/i, 'account_no'], [/mail/i, 'email'], [/salary|amount|금액|급여|price|단가/i, 'amount'], [/date|일자|날짜/i, 'date']
]
export function classifyField(name: string, values: string[]): string {
  const hits = new Map<string, number>()
  for (const v of values) for (const p of detectKinds(v)) hits.set(p.kind, (hits.get(p.kind) ?? 0) + 1)
  if (hits.size) return [...hits.entries()].sort((a, b) => b[1] - a[1])[0]![0]
  for (const [re, k] of NAME_HINT) if (re.test(name)) return k
  return 'general'
}
export const SENSITIVITY_LABEL: Record<string, string> = {
  personal: '개인 식별', resident_no: '주민등록번호', phone: '전화번호', account_no: '계좌번호', card_no: '카드번호',
  email: '이메일', amount: '금액', date: '일자', general: '일반'
}
export { PATTERNS }
