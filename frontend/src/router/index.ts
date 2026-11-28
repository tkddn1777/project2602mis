import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '../stores/session'

// 화면, 경로, 권한의 계약 (contracts/ui-routes.md). 권한 이름은 백엔드 RBAC 표(platform/rbac.ts)와 같다.
// 역할에 맞지 않는 경로는 진입을 막고 /forbidden 에 사유를 표시한다 (공통 규칙).
declare module 'vue-router' { interface RouteMeta { permission?: string[]; auth?: boolean; title?: string } }
const p = (...x: string[]) => x
export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', component: () => import('../pages/D0Dashboard.vue'), meta: { title: '대시보드' } },
    { path: '/work', component: () => import('../pages/S0Work.vue'), meta: { auth: true, title: '작업 목록' } },
    { path: '/intake', component: () => import('../pages/IntakeList.vue'), meta: { permission: p('intake.read'), title: '비식별 탑재' } },
    { path: '/intake/:batchId', component: () => import('../pages/S1Intake.vue'), meta: { permission: p('intake.read'), title: '반입 건' } },
    { path: '/scenarios', component: () => import('../pages/ScenarioList.vue'), meta: { permission: p('scenario.read'), title: '시나리오' } },
    { path: '/authoring/:versionId', component: () => import('../pages/S2Authoring.vue'), meta: { permission: p('scenario.read'), title: '시나리오 저작' } },
    { path: '/sop', component: () => import('../pages/SopClauses.vue'), meta: { permission: p('sop.read'), title: 'SOP 조문' } },
    { path: '/curricula', component: () => import('../pages/CurriculumList.vue'), meta: { permission: p('curriculum.manage'), title: '과정 편성' } },
    { path: '/curricula/:id', component: () => import('../pages/S3Curriculum.vue'), meta: { permission: p('curriculum.manage'), title: '편성·배정' } },
    { path: '/curricula/:id/completion', component: () => import('../pages/S6Completion.vue'), meta: { permission: p('completion.manage'), title: '성과·수료' } },
    { path: '/runs', component: () => import('../pages/PracticeList.vue'), meta: { permission: p('practice.run'), title: '내 실습' } },
    { path: '/practice/:runId', component: () => import('../pages/S4Practice.vue'), meta: { permission: p('practice.run'), title: '모의 실습' } },
    { path: '/gradings', component: () => import('../pages/GradingList.vue'), meta: { permission: p('result.own.read'), title: '채점 결과' } },
    { path: '/gradings/:id', component: () => import('../pages/S5AGradingResult.vue'), meta: { permission: p('result.own.read', 'grading.admin.read', 'expert.queue'), title: '채점 결과' } },
    { path: '/admin/gradings', component: () => import('../pages/S5BGradingAdmin.vue'), meta: { permission: p('grading.admin.read'), title: '채점 관리' } },
    { path: '/expert/queue', component: () => import('../pages/E1ExpertQueue.vue'), meta: { permission: p('expert.queue'), title: '전문가 검토' } },
    { path: '/expert/queue/:kind/:id', component: () => import('../pages/E1ExpertDetail.vue'), meta: { permission: p('expert.queue'), title: '전문가 검토' } },
    { path: '/admin/roles', component: () => import('../pages/R1Roles.vue'), meta: { permission: p('user.read'), title: '사용자·권한' } },
    { path: '/admin/llm', component: () => import('../pages/A1LlmAdmin.vue'), meta: { permission: p('llm.review.read'), title: 'AI 공급원' } },
    { path: '/admin/holidays', component: () => import('../pages/H1Holidays.vue'), meta: { auth: true, title: '공휴일' } },
    { path: '/gates', component: () => import('../pages/GatesPage.vue'), meta: { auth: true, title: '통제 지점' } },
    { path: '/forbidden', component: () => import('../pages/Forbidden.vue'), meta: { title: '권한 없음' } },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})
router.beforeEach(async (to) => {
  const s = useSession()
  if (!s.ready) await s.load()
  const perm = to.meta.permission
  if ((perm || to.meta.auth) && !s.loggedIn) { s.loginOpen = true; return to.fullPath === '/' ? true : { path: '/', query: { next: to.fullPath } } }
  if (perm && !perm.some((x) => s.can(x))) return { path: '/forbidden', query: { need: perm.join(','), from: to.fullPath } }
})
router.afterEach((to) => { document.title = `${to.meta.title ?? ''} · 디지털 사수 온보딩 시뮬레이터` })
