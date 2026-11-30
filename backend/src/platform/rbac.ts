import { config } from './config.js'
// RBAC: 역할 → 권한 매트릭스. 화면과 API 가 같은 표를 쓴다 (FR-002, U8).
// 사용자는 여러 역할을 가질 수 있으나 세션의 활성 역할 하나만 권한 판단에 쓴다.
export const ROLES = ['trainee', 'expert', 'hr', 'it', 'security', 'admin'] as const
export type Role = (typeof ROLES)[number]
export const ROLE_LABEL: Record<Role, string> = {
  trainee: '신입사원', expert: '현업 전문가', hr: 'HR·교육 담당자', it: 'IT·전산 담당자', security: '보안 담당자', admin: '관리자'
}
export const PERMISSIONS = [
  'practice.run', 'result.own.read', 'scenario.read', 'scenario.author', 'intake.read', 'intake.operate',
  'curriculum.manage', 'completion.manage', 'expert.queue', 'infosec.record', 'llm.review.read', 'llm.audit',
  'user.read', 'role.grant', 'holiday.manage', 'admin.overview', 'grading.admin.read', 'sop.read', 'audit.read', 'test.llm.mode'
] as const
export type Permission = (typeof PERMISSIONS)[number]

// '관리자'는 조회·감독 역할이다. 점수 확정, 게이트 해제, 강제 승인 권한은 어떤 역할에도 없다 (원칙 II, FR-043).
export const MATRIX: Record<Role, Permission[]> = {
  trainee: ['practice.run', 'result.own.read', 'sop.read'],
  expert: ['scenario.read', 'scenario.author', 'expert.queue', 'sop.read'],
  hr: ['scenario.read', 'curriculum.manage', 'completion.manage', 'sop.read'],
  it: ['intake.read', 'intake.operate', 'user.read', 'role.grant', 'holiday.manage', 'audit.read', 'scenario.read', 'sop.read', 'llm.review.read'],
  security: ['intake.read', 'infosec.record', 'llm.review.read', 'llm.audit', 'audit.read', 'sop.read'],
  admin: ['admin.overview', 'grading.admin.read', 'scenario.read', 'intake.read', 'user.read', 'audit.read', 'sop.read']
}
export const PERMISSION_LABEL: Record<Permission, string> = {
  'practice.run': '모의 실습', 'result.own.read': '본인 채점 결과', 'scenario.read': '시나리오 열람', 'scenario.author': '시나리오 저작·게시',
  'intake.read': '반입 현황 조회', 'intake.operate': '반입·변환·탑재 승인', 'curriculum.manage': '과정 편성·배정', 'completion.manage': '수료 판정·발급',
  'expert.queue': '보류·이의 확정', 'infosec.record': '보안성 검토 결과 입력', 'llm.review.read': 'AI 공급원 현황 조회', 'llm.audit': 'AI 전송 기록 감사',
  'user.read': '사용자 조회', 'role.grant': '역할 부여·회수', 'holiday.manage': '공휴일 관리', 'admin.overview': '운영 현황 감독',
  'grading.admin.read': '채점 관리 조회·Rubric 요청', 'sop.read': 'SOP 조문 열람', 'audit.read': '변경 이력 조회',
  'test.llm.mode': '시험용 AI 응답 모드 (시험 환경 한정)'
}

// 2차 (FR-213, research P2-R6): 시험용 AI 가 켜진 환경에서만 관리자·IT 에 실습·시험 권한을 더한다.
// 운영(APP_ENV=production)에서는 config 검사가 시험용 AI 를 막으므로 이 권한이 생길 수 없다. 신입사원에게는 test.llm.mode 를 주지 않는다.
export const TEST_ENV_EXTRA: Partial<Record<Role, Permission[]>> = {
  admin: ['practice.run', 'result.own.read', 'test.llm.mode'],
  it: ['practice.run', 'result.own.read', 'test.llm.mode']
}
export const testEnvironment = () => config.testLlm
export function effectivePermissions(role: Role): Permission[] {
  const extra = testEnvironment() ? (TEST_ENV_EXTRA[role] ?? []) : []
  return [...MATRIX[role], ...extra.filter((p) => !MATRIX[role].includes(p))]
}
export const isTestEnvOnly = (role: Role, p: Permission) => !MATRIX[role].includes(p) && effectivePermissions(role).includes(p)
export const can = (role: Role, p: Permission) => effectivePermissions(role).includes(p)
