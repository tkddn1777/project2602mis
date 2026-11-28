// 민감 패턴 목록. 반입 잔존 점검(M03)과 AI 전송 전 자유 입력 점검(M14)이 같은 목록을 쓴다.
// 보안 부서 기준을 받기 전까지의 시험용 기본 패턴이다 (원칙 IV: 기준 확정 시 교체).
export interface Pattern { kind: string; label: string; re: RegExp }
export const PATTERNS: Pattern[] = [
  { kind: 'resident_no', label: '주민등록번호', re: /\b\d{6}-?[1-4]\d{6}\b/ },
  { kind: 'card_no', label: '카드번호', re: /\b\d{4}-\d{4}-\d{4}-\d{4}\b/ },
  { kind: 'phone', label: '전화번호', re: /\b(01[016789]|0\d{1,2})[-. ]?\d{3,4}[-. ]?\d{4}\b/ },
  { kind: 'account_no', label: '계좌번호', re: /\b\d{3,6}-\d{2,6}-\d{4,8}\b/ },
  { kind: 'email', label: '이메일', re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/ }
]
// 값을 돌려주지 않고 종류만 돌려준다 (원칙 III)
export function detectKinds(text: string | null | undefined): Pattern[] {
  if (!text) return []
  return PATTERNS.filter((p) => p.re.test(text))
}
