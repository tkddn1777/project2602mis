<script setup lang="ts">
// R1 사용자·권한 관리 (RBAC, FR-006, T045). IT 담당자가 역할을 부여·회수하고 전문가의 담당 직무를 지정한다.
// 관리자·보안 담당자는 조회만 한다. 본인 역할은 바꿀 수 없고 모든 변경은 이력으로 남는다. 이름·계정은 마스킹.
import { computed, onMounted, ref } from 'vue'
import { api, put, del } from '../api/client'
import { JOB_LABEL, ROLE_LABEL, ROLE_ORDER, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'

interface U { userId: number; name: string; loginId: string; jobFamily: string | null; roles: string[]; expertJobs: string[]; lastLogin: string | null }
const s = useSession()
const users = ref<U[]>([])
const audit = ref<Record<string, unknown>[]>([])
const access = ref<Record<string, unknown>[]>([])
const selId = ref<number | ''>('')
const role = ref('trainee')
const jobs = ref<string[]>([])
const msg = ref(''); const err = ref('')
const filter = ref('')
const canGrant = computed(() => s.can('role.grant'))
const sel = computed(() => users.value.find((u) => u.userId === selId.value) ?? null)
const shown = computed(() => users.value.filter((u) => !filter.value || u.roles.includes(filter.value)))
const grantReason = computed(() => !sel.value ? '사용자를 고르세요' : sel.value.userId === s.me!.userId ? '본인의 역할은 바꿀 수 없습니다' : role.value === 'expert' && !jobs.value.length ? '현업 전문가는 담당 직무를 1개 이상 지정해야 합니다' : null)
const jobText = (v: unknown) => (v ? String(v).split(',').map((j) => JOB_LABEL[j] ?? j).join('/') : '-')

async function load() {
  users.value = await api<U[]>('/users')
  audit.value = s.can('audit.read') ? await api('/role-audit') : []
  access.value = canGrant.value ? await api('/access-requests') : []
}
onMounted(load)
function pickUser() { if (sel.value?.expertJobs.length) jobs.value = [...sel.value.expertJobs] }
async function grant() {
  msg.value = ''; err.value = ''
  try { await put(`/users/${selId.value}/roles/${role.value}`, { jobFamilies: jobs.value }); msg.value = `${sel.value!.name}에게 ${ROLE_LABEL[role.value]} 역할을 부여했습니다. 변경 이력에 기록됩니다.`; await load() }
  catch (e) { err.value = (e as Error).message }
}
async function revoke(u: U, r: string) {
  msg.value = ''; err.value = ''
  if (!confirm(`${u.name}의 ${ROLE_LABEL[r]} 역할을 회수할까요? 진행 중인 세션에도 즉시 반영됩니다.`)) return
  try { await del(`/users/${u.userId}/roles/${r}`); msg.value = `${u.name}의 ${ROLE_LABEL[r]} 역할을 회수했습니다.`; await load() }
  catch (e) { err.value = (e as Error).message }
}
</script>
<template>
  <div class="page">
    <h1>사용자·권한 관리</h1>
    <p class="lead">역할 기반 접근 제어(RBAC)입니다. 사용자는 여러 역할을 가질 수 있으나 한 번에 활성 역할 하나로만 동작합니다. 이름과 계정은 마스킹해서 보입니다.</p>
    <p v-if="!canGrant"><span class="ds-badge wait">조회 전용</span> 현재 역할({{ ROLE_LABEL[s.me!.activeRole] }})은 역할을 부여·회수할 수 없습니다. IT 담당자만 가능합니다.</p>

    <section v-if="canGrant" class="panel" style="margin-bottom:16px">
      <h3>역할 부여</h3>
      <div class="formgrid">
        <div class="ds-field"><label for="ru">사용자</label>
          <select id="ru" v-model="selId" class="ds-select" @change="pickUser"><option value="">선택</option><option v-for="u in users" :key="u.userId" :value="u.userId">{{ u.name }} · {{ u.loginId }} · {{ u.roles.map((r) => ROLE_LABEL[r]).join('/') }}</option></select></div>
        <div class="ds-field"><label for="rr">역할</label>
          <select id="rr" v-model="role" class="ds-select"><option v-for="r in ROLE_ORDER" :key="r" :value="r">{{ ROLE_LABEL[r] }}</option></select></div>
        <div v-if="role === 'expert'" class="ds-field"><span class="lbl">담당 직무 (1개 이상)</span>
          <div><label v-for="(l, k) in JOB_LABEL" :key="k" class="ds-check"><input v-model="jobs" type="checkbox" :value="k" /> {{ l }}</label></div></div>
      </div>
      <div class="ds-btnbar" style="margin-top:12px"><ReasonButton kind="primary" :reason="grantReason" @click="grant">부여</ReasonButton></div>
      <p v-if="msg" role="status" class="ds-inline-warn" style="background:var(--done-bg);border-color:var(--done-border);color:var(--done-fg)">{{ msg }}</p>
      <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    </section>

    <section v-if="access.length" class="panel" style="margin-bottom:16px">
      <h3>접근 권한 확인 요청 (G3)</h3>
      <p class="muted small">SSO 인증에 실패한 사용자가 보낸 요청입니다. 개인 작업 내용은 포함되지 않습니다. 계정 확인 후 필요한 역할을 부여하세요.</p>
      <table class="ds-table"><thead><tr><th>#</th><th>인증 시도</th><th>사유</th><th>요청 시각</th><th>상태</th></tr></thead>
        <tbody><tr v-for="a in access" :key="String(a.request_id)"><td class="mono">{{ a.request_id }}</td><td class="mono">#{{ a.auth_id }} · {{ fmtDate(a.attempted_at) }}</td><td>{{ a.detail }}</td><td>{{ fmtDate(a.requested_at) }}</td>
          <td><StatusBadge :value="1" :text="a.cleared_at ? '처리됨' : '확인 대기'" :tone="a.cleared_at ? 'done' : 'wait'" /></td></tr></tbody></table>
    </section>

    <div class="toolbar"><label for="rf">역할로 거르기</label><select id="rf" v-model="filter"><option value="">전체 ({{ users.length }}명)</option><option v-for="r in ROLE_ORDER" :key="r" :value="r">{{ ROLE_LABEL[r] }}</option></select></div>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>이름</th><th>계정</th><th>직무</th><th>보유 역할</th><th>최근 로그인</th><th v-if="canGrant">회수</th></tr></thead>
      <tbody><tr v-for="u in shown" :key="u.userId" :class="{ me: u.userId === s.me!.userId }">
        <td>{{ u.name }}<span v-if="u.userId === s.me!.userId" class="ds-badge draft">나</span></td><td class="mono small">{{ u.loginId }}</td><td>{{ u.jobFamily ? JOB_LABEL[u.jobFamily] : '-' }}</td>
        <td><span class="chips"><span v-for="r in u.roles" :key="r" class="ds-badge done">{{ ROLE_LABEL[r] }}<template v-if="r === 'expert' && u.expertJobs.length"> · {{ u.expertJobs.map((j) => JOB_LABEL[j]).join('/') }}</template></span></span></td>
        <td class="small">{{ fmtDate(u.lastLogin) }}</td>
        <td v-if="canGrant"><span class="chips">
          <ReasonButton v-for="r in u.roles" :key="r" size="sm" :reason="u.userId === s.me!.userId ? '본인 역할은 바꿀 수 없음' : null" @click="revoke(u, r)">{{ ROLE_LABEL[r] }} 회수</ReasonButton>
        </span></td>
      </tr></tbody>
    </table></div>
    <template v-if="audit.length">
      <div class="section-title"><h2>역할 변경 이력</h2><span>변경자·시각·직무가 남고 수정·삭제할 수 없습니다</span></div>
      <div class="tablewrap"><table class="ds-table">
        <thead><tr><th>#</th><th>대상</th><th>역할</th><th>구분</th><th>직무</th><th>변경자</th><th>시각</th></tr></thead>
        <tbody><tr v-for="a in audit" :key="String(a.audit_id)"><td class="mono">{{ a.audit_id }}</td><td>{{ a.name }}</td><td>{{ ROLE_LABEL[String(a.role)] }}</td><td><StatusBadge :value="String(a.action)" /></td><td>{{ jobText(a.job_family) }}</td><td>{{ a.changed_by }}</td><td class="small">{{ fmtDate(a.changed_at) }}</td></tr></tbody>
      </table></div>
    </template>
    <p class="muted small" style="margin-top:12px">공휴일 목록은 <router-link to="/admin/holidays">공휴일 관리</router-link>에서 봅니다.</p>
  </div>
</template>
