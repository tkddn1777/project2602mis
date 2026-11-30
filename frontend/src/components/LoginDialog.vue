<script setup lang="ts">
// L1 사내 계정(SSO) 로그인 (FR-001, FR-004). 자체 비밀번호·가입 수단은 없다.
// 시험용 인증에서는 시드 계정을 고른다(이름 마스킹). 실패하면 G3 블록과 접근 권한 확인 요청을 보인다. 개인 작업 내용은 보이지 않는다.
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, post, ApiError, type GateInfo } from '../api/client'
import { ROLE_LABEL, ROLE_ORDER, JOB_LABEL } from '../api/labels'
import { useSession } from '../stores/session'
import GateBlock from './GateBlock.vue'

interface Acct { userId: number; nameMasked: string; jobFamily: string | null; roles: string[]; expertJobs: string[] }
const s = useSession()
const router = useRouter()
const route = useRoute()
const accts = ref<Acct[]>([])
const tab = ref('all')
const picked = ref<Acct | null>(null)
const role = ref('')
const gate = ref<GateInfo | null>(null)
const attemptId = ref<number | null>(null)
const requested = ref('')
const busy = ref(false)
const err = ref('')
const first = ref<HTMLElement>()
const downOnScrim = ref(false)

onMounted(async () => {
  try { accts.value = await api<Acct[]>('/auth/test-accounts') } catch (e) { err.value = (e as Error).message }
  nextTick(() => first.value?.focus())
})
const groups = computed(() => ROLE_ORDER.filter((r) => tab.value === 'all' || tab.value === r)
  .map((r) => ({ role: r, list: accts.value.filter((a) => a.roles[0] === r || (tab.value === r && a.roles.includes(r))) })).filter((g) => g.list.length))
function pick(a: Acct) { picked.value = a; role.value = tab.value !== 'all' && a.roles.includes(tab.value) ? tab.value : a.roles[0]!; gate.value = null }
async function submit() {
  if (!picked.value) return
  busy.value = true; err.value = ''
  try {
    await s.login(picked.value.userId, role.value)
    const next = typeof route.query.next === 'string' ? route.query.next : '/work'
    router.push(next)
  } catch (e) { err.value = (e as Error).message } finally { busy.value = false }
}
async function simulateFail() {
  requested.value = ''
  try { await post('/auth/test-login', { simulateFailure: true }) }
  catch (e) { const x = e as ApiError; gate.value = x.gate ?? null; attemptId.value = (x.gate?.authAttemptId as number) ?? null; picked.value = null }
}
async function requestAccess() {
  if (!attemptId.value) return
  try { await post(`/auth-attempts/${attemptId.value}/access-requests`); requested.value = 'IT 부서에 접근 권한 확인을 요청했습니다. IT 담당자의 작업 목록에 올라갑니다.' }
  catch (e) { requested.value = (e as Error).message }
}
</script>
<template>
  <!-- 2차 (FR-291): 바깥 클릭 닫기는 scrim 자체에서 누르고 뗀 경우만(여는 클릭이 닫기로 이어지지 않게), 닫으면 연 버튼으로 초점 복귀 -->
  <div class="scrim" @keydown.esc="s.closeLogin()" @mousedown.self="downOnScrim = true" @click.self="downOnScrim && s.closeLogin(); downOnScrim = false">
    <div class="dialog login" role="dialog" aria-modal="true" aria-labelledby="lg-t">
      <h2 id="lg-t" ref="first" tabindex="-1">사내 계정(SSO)으로 로그인</h2>
      <p class="sub"><span class="ds-badge wait">시험용 인증</span> 실제 SSO 연동 전이라 비밀번호 없이 시드 계정을 고릅니다. 이름은 마스킹해서 보입니다.</p>
      <div class="tabs" role="tablist" aria-label="역할별 계정">
        <button role="tab" :aria-selected="tab === 'all'" @click="tab = 'all'">전체</button>
        <button v-for="r in ROLE_ORDER" :key="r" role="tab" :aria-selected="tab === r" @click="tab = r">{{ ROLE_LABEL[r] }}</button>
      </div>
      <div class="acct" role="listbox" aria-label="계정 목록">
        <template v-for="g in groups" :key="g.role">
          <div class="group-h">{{ ROLE_LABEL[g.role] }} · {{ g.list.length }}명</div>
          <button v-for="a in g.list" :key="a.userId" role="option" :aria-selected="picked?.userId === a.userId" :aria-pressed="picked?.userId === a.userId" @click="pick(a)" @dblclick="pick(a); submit()">
            <strong>{{ a.nameMasked }}</strong>
            <span class="muted">{{ a.jobFamily ? JOB_LABEL[a.jobFamily] + ' 직무' : '' }}{{ a.expertJobs.length ? ' · 담당 ' + a.expertJobs.map((j) => JOB_LABEL[j]).join('/') : '' }}</span>
            <span class="chips" style="margin-left:auto"><span v-for="r in a.roles" :key="r" class="ds-badge done">{{ ROLE_LABEL[r] }}</span></span>
          </button>
        </template>
        <p v-if="!accts.length && !err" class="muted">계정을 불러오는 중…</p>
      </div>
      <div v-if="picked && picked.roles.length > 1" class="toolbar">
        <label for="lg-role">역할이 여러 개입니다. 이번에 사용할 역할 (로그인 후 상단에서 전환 가능)</label>
        <select id="lg-role" v-model="role"><option v-for="r in picked.roles" :key="r" :value="r">{{ ROLE_LABEL[r] }}</option></select>
      </div>
      <GateBlock v-if="gate" :gate="gate">
        <button v-if="attemptId && !requested" class="ds-btn sm" @click="requestAccess">접근 권한 확인 요청</button>
        <div v-if="requested" role="status" class="muted">{{ requested }}</div>
      </GateBlock>
      <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
      <div class="toolbar" style="margin-top:12px;justify-content:space-between">
        <button class="ds-btn quiet sm" @click="simulateFail">인증 실패 시험 (G3)</button>
        <span style="display:flex;gap:8px;align-items:center">
          <span v-if="!picked" class="muted" style="font-size:12.5px">계정을 먼저 선택하세요</span>
          <button class="ds-btn" @click="s.closeLogin()">닫기</button>
          <button class="ds-btn primary" data-testid="login-submit" :aria-disabled="!picked || busy" @click="picked && !busy && submit()">로그인</button>
        </span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.login{width:min(640px,100%)}
.tabs{display:flex;gap:2px;flex-wrap:wrap;border-bottom:1px solid var(--border);margin-bottom:var(--sp-3)}
.tabs button{font:inherit;font-size:13px;padding:6px 10px;background:none;border:0;border-bottom:2px solid transparent;color:var(--text-2);cursor:pointer}
.tabs button[aria-selected="true"]{color:var(--primary);border-bottom-color:var(--primary);font-weight:700}
</style>
