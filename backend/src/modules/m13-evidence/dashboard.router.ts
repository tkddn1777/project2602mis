// D0 대시보드 (FR-003): 서비스의 주요 기능과 흐름을 한눈에 보이고, 잠금 사유를 글자로 붙인다.
// 로그인 전에는 기능 소개만, 로그인 후에는 역할에 맞는 현황 표(차트 없음, ui-routes 공통 규칙)를 보인다.
import { Router } from 'express'
import { db } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { can, effectivePermissions, isTestEnvOnly, PERMISSION_LABEL, ROLE_LABEL, ROLES, type Permission, type Role } from '../../platform/rbac.js'
import { requireAuth } from '../../platform/session.js'

export const dashboard = Router()

interface Feature { key: string; step: number; uc: string; title: string; summary: string; route: string; permission: Permission; gates: string[] }
const FEATURES: Feature[] = [
  { key: 'intake', step: 1, uc: 'UC2', title: '민감 데이터 비식별 탑재', route: '/intake', permission: 'intake.read', gates: ['G0', 'G1'],
    summary: '원천 데이터를 마스킹·합성으로 변환하고 잔존 점검과 보안성 검토를 통과한 회차만 실습 환경에 올립니다. 원본 값은 어디에도 저장되지 않습니다.' },
  { key: 'authoring', step: 2, uc: 'UC1', title: '시나리오·채점 기준 저작', route: '/scenarios', permission: 'scenario.read', gates: ['G2'],
    summary: '직무별 분기형 시나리오의 단계마다 SOP 조문을 연결하고 Rubric 을 정해 게시합니다. 게시된 판은 바꿀 수 없고 새 판으로 고칩니다.' },
  { key: 'curriculum', step: 3, uc: 'UC6', title: '과정 편성·배정', route: '/curricula', permission: 'curriculum.manage', gates: ['H3'],
    summary: '게시된 시나리오 판으로 직무별 커리큘럼을 묶고 신입사원을 배정합니다. 이전 판이 섞인 과정으로는 배정할 수 없습니다.' },
  { key: 'practice', step: 4, uc: 'UC3·UC4', title: '클론 샌드박스 실습·디지털 사수', route: '/runs', permission: 'practice.run', gates: ['G4', 'G5'],
    summary: '실제 업무 프로그램을 재현한 화면에서 실습하고, AI 디지털 사수에게서 연결 조문만 인용한 교정 피드백을 받습니다.' },
  { key: 'grading', step: 5, uc: 'UC5', title: '미션 채점·판정 오류 신고', route: '/gradings', permission: 'result.own.read', gates: ['G6', 'G7'],
    summary: 'Rubric 으로 단계별 점수·감점 사유·근거 조문을 확인하고 판정 오류를 신고합니다. 재실습은 횟수 제한이 없습니다.' },
  { key: 'expert', step: 6, uc: 'UC5', title: '평가 보류·이의 확정', route: '/expert/queue', permission: 'expert.queue', gates: ['G7'],
    summary: 'AI 평가가 보류되거나 이의가 접수된 건을 담당 직무 전문가가 배점·연결 조문 안에서 확정합니다. 3영업일을 넘기면 지연으로 표시됩니다.' },
  { key: 'completion', step: 7, uc: 'UC6', title: '성과 집계·수료 처리', route: '/curricula', permission: 'completion.manage', gates: ['G8', 'G9'],
    summary: '이수와 채점 상태를 표로 보고 수료 기준(시나리오별 객관 득점률 80%)으로 판정한 뒤 수료증을 발급합니다.' },
  { key: 'admin-gradings', step: 8, uc: 'UC5', title: '채점 관리 감독', route: '/admin/gradings', permission: 'grading.admin.read', gates: ['G6'],
    summary: '미채점·이의·보류 건을 마스킹 이름으로 감독하고 전문가에게 Rubric 등록을 요청합니다. 점수를 바꾸는 권한은 없습니다.' },
  { key: 'llm', step: 9, uc: 'FR-055', title: 'AI 공급원 검토·전송 감사', route: '/admin/llm', permission: 'llm.review.read', gates: [],
    summary: 'AI 공급원의 보안성 검토 결과를 기록하고, AI 로 실제 전송된 내용을 감사합니다. 통과 기록이 없으면 전송하지 않습니다.' },
  { key: 'roles', step: 10, uc: 'RBAC', title: '사용자·권한 관리', route: '/admin/roles', permission: 'user.read', gates: ['G3'],
    summary: '사용자에게 역할을 부여·회수하고 전문가의 담당 직무를 지정합니다. 모든 변경은 이력으로 남고 본인 역할은 바꿀 수 없습니다.' }
]
const rolesFor = (p: Permission) => ROLES.filter((r) => can(r, p))
const lockReasonFor = (f: Feature) => `${rolesFor(f.permission).map((r) => ROLE_LABEL[r]).join('·')} 역할로 이용할 수 있습니다`

dashboard.get('/dashboard/features', async (req, res) => {
  const role = req.auth?.activeRole
  res.json({
    features: FEATURES.map((f) => ({
      key: f.key, step: f.step, uc: f.uc, title: f.title, summary: f.summary, route: f.route, gates: f.gates,
      roles: rolesFor(f.permission).map((r) => ROLE_LABEL[r]),
      state: !role ? 'locked' : can(role, f.permission) ? 'available' : 'restricted',
      lockReason: !role ? '로그인 후 이용할 수 있습니다. ' + lockReasonFor(f) : can(role, f.permission) ? null : `현재 역할(${ROLE_LABEL[role]})로는 이용할 수 없습니다. ${lockReasonFor(f)}`
    })),
    // RBAC 매트릭스: 화면·API 가 같은 표를 쓴다
    matrix: { roles: ROLES.map((r) => ({ key: r, label: ROLE_LABEL[r] })), permissions: (Object.keys(PERMISSION_LABEL) as Permission[]).map((p) => ({ key: p, label: PERMISSION_LABEL[p], roles: rolesFor(p), testOnlyRoles: ROLES.filter((r) => isTestEnvOnly(r, p)) })) },
    testAuth: config.testAuth, testLlm: config.testLlm
  })
})

// 서비스 현황: 로그인 사용자에게만. 개인 작업 내용은 담지 않고 집계만 (FR-003)
dashboard.get('/dashboard/summary', requireAuth, async (req, res) => {
  const n = (sql: string) => db.num(sql)
  const role: Role = req.auth!.activeRole
  const pipeline = [
    { key: 'intake', label: '탑재된 실습 데이터셋', value: await n('SELECT COUNT(*) FROM loaded_dataset'), sub: `반입 건 ${await n('SELECT COUNT(*) FROM intake_batch')}건` },
    { key: 'authoring', label: '게시된 시나리오', value: await n('SELECT COUNT(*) FROM v_current_version'), sub: `초안 ${await n("SELECT COUNT(*) FROM scenario_version WHERE status='draft'")}건 · 전체 판 ${await n('SELECT COUNT(*) FROM scenario_version')}개` },
    { key: 'curriculum', label: '배정된 신입사원', value: await n('SELECT COUNT(DISTINCT trainee_id) FROM session_assignment'), sub: `과정 ${await n('SELECT COUNT(*) FROM curriculum')}개 · 신입사원 ${await n("SELECT COUNT(DISTINCT user_id) FROM user_role WHERE role='trainee'")}명` },
    { key: 'practice', label: '실습', value: await n('SELECT COUNT(*) FROM practice_run'), sub: `진행 중 ${await n('SELECT COUNT(*) FROM practice_run WHERE ended_at IS NULL')}건 · 제출 ${await n('SELECT COUNT(*) FROM step_attempt')}회` },
    { key: 'grading', label: '채점 결과', value: await n('SELECT COUNT(*) FROM mission_grading'), sub: `전문가 확정 ${await n('SELECT COUNT(*) FROM expert_resolution')}건 · 큐 ${await n('SELECT COUNT(*) FROM v_expert_queue')}건` },
    { key: 'completion', label: '발급된 수료증', value: await n("SELECT COUNT(*) FROM certificate_issue WHERE result='issued'"), sub: `충족 판정 ${await n("SELECT COUNT(*) FROM v_latest_judgment WHERE result='met'")}건 · 미충족 ${await n("SELECT COUNT(*) FROM v_latest_judgment WHERE result='unmet'")}건` }
  ]
  const gates = await db.rows<{ gate_code: string; gate_name: string; current_blocks: number }>(`SELECT d.gate_code, d.gate_name, (SELECT COUNT(*) FROM v_gate_judgment j WHERE j.gate_code=d.gate_code) AS current_blocks FROM gate_def d ORDER BY d.gate_code`)
  const curricula = can(role, 'curriculum.manage') || can(role, 'admin.overview') ? await db.rows(`SELECT c.name, c.job_family,
      COUNT(k.assignment_id) AS assigned, SUM(k.done_scenarios = k.total_scenarios) AS all_done,
      SUM(k.judgment_status='met') AS met, SUM(k.issue_status='issued') AS issued, SUM(k.cnt_withheld + k.cnt_appeal + k.cnt_ungraded) AS pending
    FROM curriculum c LEFT JOIN v_assignment_kpi k ON k.curriculum_id=c.curriculum_id GROUP BY c.curriculum_id, c.name, c.job_family ORDER BY c.curriculum_id`) : []
  const grading = await db.rows("SELECT display_status, COUNT(*) AS n FROM v_grading_status GROUP BY display_status ORDER BY display_status")
  res.json({ pipeline, gates, curricula, grading, permissions: effectivePermissions(role).map((p) => PERMISSION_LABEL[p]) })
})
