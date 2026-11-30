<script setup lang="ts">
// 앱 셸: 상단 바(좌: 서비스명·주 메뉴, 우: 로그인/사용자·역할 전환·로그아웃), 시험용 고정 표시, 무동작 안내
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { onUnauthorized } from './api/client'
import { JOB_LABEL } from './api/labels'
import { useSession } from './stores/session'
import { useIdleTimeout } from './composables/idleTimeout'
import LoginDialog from './components/LoginDialog.vue'
import RoleSwitcher from './components/RoleSwitcher.vue'

const s = useSession()
const router = useRouter()
const route = useRoute()
const { warning } = useIdleTimeout()
onUnauthorized(() => { if (s.me) { s.me = null; s.expired = true; s.loginOpen = true } })

// 역할별 주 메뉴: 활성 역할의 권한으로만 보인다
const NAV: { to: string; label: string; perm?: string; auth?: boolean }[] = [
  { to: '/', label: '대시보드' }, { to: '/work', label: '작업 목록', auth: true },
  { to: '/runs', label: '내 실습', perm: 'practice.run' }, { to: '/gradings', label: '채점 결과', perm: 'result.own.read' },
  { to: '/scenarios', label: '시나리오', perm: 'scenario.read' }, { to: '/expert/queue', label: '전문가 검토', perm: 'expert.queue' },
  { to: '/curricula', label: '과정·수료', perm: 'curriculum.manage' }, { to: '/intake', label: '비식별 탑재', perm: 'intake.read' },
  { to: '/admin/gradings', label: '채점 관리', perm: 'grading.admin.read' }, { to: '/admin/llm', label: 'AI 공급원', perm: 'llm.review.read' },
  { to: '/admin/roles', label: '사용자·권한', perm: 'user.read' }, { to: '/sop', label: 'SOP 조문', perm: 'sop.read' }, { to: '/gates', label: '통제 지점', auth: true }
]
const nav = computed(() => NAV.filter((n) => (n.perm ? s.can(n.perm) : n.auth ? s.loggedIn : true)))
async function out() { await s.logout(); router.push('/') }
</script>
<template>
  <a href="#main" class="skip">본문으로 건너뛰기</a>
  <div v-if="s.testAuth" class="testbanner" role="note">
    <span class="ds-badge wait">시험용</span> 시험용 인증·시험용 AI 사용 중입니다. 모든 데이터는 합성(시드) 값이며 실제 업무에 영향을 주지 않습니다.
  </div>
  <header class="topbar">
    <router-link to="/" class="brand" aria-label="디지털 사수 온보딩 시뮬레이터 대시보드">
      <span class="mark" aria-hidden="true">사</span><span class="name">디지털 사수<small>온보딩 시뮬레이터</small></span>
    </router-link>
    <nav aria-label="주 메뉴"><router-link v-for="n in nav" :key="n.to" :to="n.to" :class="{ exact: n.to === '/' }">{{ n.label }}</router-link></nav>
    <span class="spacer"></span>
    <div v-if="s.me" class="who">
      <span class="user" :title="s.me.expertJobs.length ? '담당 직무: ' + s.me.expertJobs.map((j) => JOB_LABEL[j]).join('·') : ''">
        <span class="avatar" aria-hidden="true">{{ s.me.nameMasked[0] }}</span>{{ s.me.nameMasked }}
        <span v-if="s.me.activeRole === 'expert' && s.me.expertJobs.length" class="muted">({{ s.me.expertJobs.map((j) => JOB_LABEL[j]).join('·') }})</span>
      </span>
      <RoleSwitcher />
      <button class="ds-btn sm" @click="out">로그아웃</button>
    </div>
    <button v-else class="ds-btn primary" data-testid="login-open" @click="s.openLogin($event.currentTarget)">로그인</button>
  </header>
  <div v-if="warning" class="idlebar" role="alert">1분 뒤 무동작으로 자동 로그아웃됩니다. 저장하지 않은 입력이 사라질 수 있습니다. 계속하려면 화면을 클릭하거나 키를 누르세요.</div>
  <div v-if="s.expired && !s.me" class="idlebar wait" role="status">무동작 {{ s.idleMin }}분이 지나 로그아웃되었습니다. 다시 로그인하면 실습은 마지막 제출 단계부터 이어집니다.</div>
  <main id="main" tabindex="-1"><router-view :key="route.fullPath + (s.me?.activeRole ?? '')" /></main>
  <footer class="foot">디지털 사수 온보딩 시뮬레이터 · p14.sumzip.com · 화면 규칙 SD_05 · AI 응답은 연결된 SOP 조문을 인용할 때만 표시됩니다</footer>
  <LoginDialog v-if="s.loginOpen" />
</template>
