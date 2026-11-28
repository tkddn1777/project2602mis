// 수료증 발급 어댑터 (R11, T028). 실제 발급 시스템 연동 방식은 미확정(§18-12)이라 시험용만 둔다.
export type CertMode = 'success' | 'failure' | 'noresponse'
export interface CertRequest { idempotencyKey: string; traineeRef: string; curriculum: string }
export interface CertResult { ok: boolean; externalRef?: string; failure?: string }
export interface CertificateAdapter { issue(r: CertRequest, mode?: CertMode): Promise<CertResult> }

const issuedKeys = new Map<string, string>() // 멱등성: 같은 키로는 같은 번호를 돌려준다
export const testCertificate: CertificateAdapter = {
  async issue(r, mode = 'success') {
    await new Promise((res) => setTimeout(res, 150))
    if (mode === 'failure') return { ok: false, failure: '발급 시스템이 요청을 거부했습니다(시험용)' }
    if (mode === 'noresponse') return { ok: false, failure: '발급 시스템 무응답(시험용). 재시도해도 중복 발급되지 않습니다' }
    const ref = issuedKeys.get(r.idempotencyKey) ?? `TEST-CERT-${String(issuedKeys.size + 1001).padStart(5, '0')}`
    issuedKeys.set(r.idempotencyKey, ref)
    return { ok: true, externalRef: ref }
  }
}
