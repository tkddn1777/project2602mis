// 항목별 마스킹·합성 변환 (R5, FR-012, T051). 원본 값은 요청 처리 중 메모리에서만 다루고 즉시 버린다.
// 처리 방식은 mask·synthetic 둘뿐이다(원본 유지 없음, BR-OB-05).
export type Treatment = 'mask' | 'synthetic'

function seeded(seed: number) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

export function synthesize(kind: string, recordNo: number, fieldIndex: number): string {
  const r = seeded(recordNo * 131 + fieldIndex * 7919)
  const nn = String(recordNo).padStart(2, '0')
  switch (kind) {
    case 'personal': return `가상인물 ${nn}`
    case 'resident_no': return `SYN-RRN-${nn}`
    case 'phone': return `SYN-TEL-${nn}`
    case 'account_no': return `SYN-ACC-${nn}`
    case 'card_no': return `SYN-CARD-${nn}`
    case 'email': return `user${nn}@example.invalid`
    case 'amount': return (Math.round((2_000_000 + r() * 2_500_000) / 10_000) * 10_000).toLocaleString('ko-KR')
    case 'date': return `2026-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`
    default: return `합성값-${nn}`
  }
}

// 마스킹: 형태만 남기고 숫자·글자를 가린다. 결과에 원본 숫자 패턴이 남지 않게 한다.
export function mask(value: string, kind: string): string {
  if (!value) return ''
  if (kind === 'personal') return value[0] + '*'.repeat(Math.max(1, Math.min(value.length - 1, 3)))
  if (kind === 'email') return '***@***'
  return value.replace(/[0-9]/g, '*').replace(/[A-Za-z가-힣]/g, (c, i: number) => (i === 0 ? c : '*'))
}

export function transformValue(raw: string | undefined, treatment: Treatment, kind: string, recordNo: number, fieldIndex: number): string {
  return treatment === 'synthetic' ? synthesize(kind, recordNo, fieldIndex) : mask(String(raw ?? ''), kind)
}
