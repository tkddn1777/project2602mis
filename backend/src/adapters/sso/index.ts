// SSO 어댑터 (R7, T026). 실제 SSO 연동 정보(issuer·client)가 없으면 실제 로그인은 비활성이다.
// 시험용 인증은 TEST_AUTH_ENABLED=true 일 때만 존재하고 운영 환경에서는 기동이 거부된다(config.ts).
export interface SsoAdapter { configured: boolean; loginUrl(state: string): string }
export const realSso: SsoAdapter = {
  configured: !!(process.env.SSO_ISSUER && process.env.SSO_CLIENT_ID),
  loginUrl: (state) => `${process.env.SSO_ISSUER}/authorize?client_id=${encodeURIComponent(process.env.SSO_CLIENT_ID ?? '')}&state=${state}`
}
