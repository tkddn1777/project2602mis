// 환경 변수만으로 설정한다. 출처 없는 수치는 기본값이 없고 비어 있으면 기동을 거부한다 (원칙 IV, T019).
// 수치 출처: spec.md '수치 출처 기록' — 무동작 30분(FR-007), 보존 3년(A12), AI 허용 응답 30초(A4).
function req(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`환경 변수 ${name} 가 설정되지 않았습니다 (.env 확인)`)
  return v
}
function reqNum(name: string): number {
  const n = Number(req(name))
  if (!Number.isFinite(n) || n <= 0) throw new Error(`환경 변수 ${name} 는 양수여야 합니다`)
  return n
}
const optNum = (name: string): number | null => {
  const v = process.env[name]
  if (!v) return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

export const config = {
  appEnv: process.env.APP_ENV ?? 'development',
  port: reqNum('BACKEND_PORT'),
  publicHost: process.env.PUBLIC_HOST ?? '',
  db: { host: req('DB_HOST'), port: reqNum('DB_PORT'), name: req('DB_NAME'), user: req('DB_USER'), password: req('DB_PASSWORD') },
  testAuth: process.env.TEST_AUTH_ENABLED === 'true',
  sessionSecret: req('SESSION_SECRET'),
  idleTimeoutMin: reqNum('IDLE_TIMEOUT_MIN'),
  retentionYears: reqNum('RETENTION_YEARS'),
  testLlm: process.env.TEST_LLM_ENABLED === 'true',
  llmTimeoutSec: reqNum('LLM_TIMEOUT_SEC'),
  // 실제 공급원은 보안성 검토 통과 전까지 비운다. 시험용 AI 가 켜져 있으면 'test-llm' 공급원을 쓴다 (R6)
  llmProvider: process.env.LLM_PROVIDER || (process.env.TEST_LLM_ENABLED === 'true' ? 'test-llm' : ''),
  certAdapter: (process.env.CERT_ADAPTER ?? '') as 'test' | 'real' | '',
  // 원본 파일 크기 상한. 비어 있으면 원본 반입 기능이 꺼진다 (T005, T019)
  intakeMaxFileBytes: optNum('INTAKE_MAX_FILE_BYTES'),
  // 영업일 지연 기준(FR-057, 3영업일). spec 수치 출처 기록
  expertDelayBusinessDays: 3
}
export const intakeImportEnabled = () => config.intakeMaxFileBytes !== null

// 시험용 인증·AI 는 운영 환경 표지와 함께 켜지면 기동을 거부한다 (research R7)
if (config.appEnv === 'production' && (config.testAuth || config.testLlm)) {
  throw new Error('TEST_AUTH_ENABLED / TEST_LLM_ENABLED 는 APP_ENV=production 에서 사용할 수 없습니다')
}
