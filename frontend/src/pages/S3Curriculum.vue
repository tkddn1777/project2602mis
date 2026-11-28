<script setup lang="ts">
// S3 편성·배정 (US5, T108): 게시 판만 표시, H3 차단과 '최신 게시 판으로 교체', 직무 불일치 안내
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, post, ApiError } from '../api/client'
import { JOB_LABEL, fmtDate } from '../api/labels'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
interface Detail {
  curriculum_id: number; name: string; job_family: string; created_at: string
  items: { version_id: number; version_no: number; code: string; title: string; job_family: string; display_status: string; stale: number; current_version_no: number | null }[]
  sessions: { training_session_id: number; name: string }[]
  assignments: { assignment_id: number; training_session_id: number; trainee: string; job_family: string | null; assigned_at: string; done_scenarios: number; total_scenarios: number; judgment_status: string; issue_status: string }[]
}
interface Trainee { user_id: number; name: string; job_family: string | null; assignments: number }
const route = useRoute()
const id = Number(route.params.id)
const d = ref<Detail | null>(null)
const trainees = ref<Trainee[]>([])
const sessionId = ref<number | ''>('')
const picked = ref<number[]>([])
const newSession = ref('')
const msg = ref(''); const err = ref(''); const notice = ref('')
async function load() {
  d.value = await api<Detail>(`/curricula/${id}`)
  trainees.value = (await api<{ trainees: Trainee[] }>('/curricula-options')).trainees
  if (!sessionId.value && d.value.sessions[0]) sessionId.value = d.value.sessions[0].training_session_id
}
onMounted(load)
const stale = computed(() => d.value?.items.filter((i) => Number(i.stale)) ?? [])
const inSession = computed(() => new Set(d.value?.assignments.filter((a) => a.training_session_id === sessionId.value).map((a) => a.trainee) ?? []))
const mismatch = computed(() => trainees.value.filter((t) => picked.value.includes(t.user_id) && t.job_family && t.job_family !== d.value?.job_family).length)
async function act(fn: () => Promise<unknown>, ok: string) { msg.value = ''; err.value = ''; notice.value = ''; try { const r = await fn() as { notice?: string }; msg.value = ok; if (r?.notice) notice.value = r.notice; await load() } catch (e) { err.value = (e as ApiError).message } }
const pin = () => act(() => post(`/curricula/${id}/pin`), '최신 게시 판으로 교체했습니다. 이제 새 배정을 할 수 있습니다. 기존 배정자의 이수 기록은 줄지 않습니다.')
const addSession = () => act(async () => { const r = await post<{ trainingSessionId: number }>(`/curricula/${id}/training-sessions`, { name: newSession.value }); sessionId.value = r.trainingSessionId; newSession.value = '' }, '세션을 만들었습니다.')
const assign = () => act(async () => { const r = await post(`/training-sessions/${sessionId.value}/assignments`, { traineeIds: picked.value }); picked.value = []; return r }, '배정했습니다. 신입사원의 실습 목록에 바로 반영됩니다.')
const assignReason = computed(() => stale.value.length ? '과정에 이전 판이 있어 배정할 수 없습니다' : !sessionId.value ? '세션을 먼저 만드세요' : !picked.value.length ? '신입사원을 고르세요' : null)
</script>
<template>
  <div v-if="d" class="page">
    <p class="crumb"><router-link to="/curricula">과정 편성</router-link> / {{ d.name }}</p>
    <div class="pagehead"><div><h1>{{ d.name }}</h1><p class="lead">{{ JOB_LABEL[d.job_family] }} 직무 과정 · 시나리오 {{ d.items.length }}개 · 배정 {{ d.assignments.length }}명</p></div>
      <router-link :to="`/curricula/${id}/completion`" class="ds-btn">성과·수료 보기</router-link></div>
    <NoticeBlock v-if="stale.length" label="H3" :title="`이 과정에는 현재 게시 판이 아닌 판이 ${stale.length}건 있어 새 배정이 막혀 있습니다.`">
      <p>{{ stale.map((s) => `${s.code} v${s.version_no} → 현재 v${s.current_version_no}`).join(', ') }}. 교체해도 이미 배정된 신입사원의 이수 기록은 줄지 않으며, 진행 중인 실습은 시작한 판으로 이어집니다.</p>
      <button class="ds-btn primary sm" @click="pin">최신 게시 판으로 교체</button>
    </NoticeBlock>
    <p v-if="msg" role="status" class="okmsg">{{ msg }}</p>
    <NoticeBlock v-if="notice" tone="wait" label="안내" :title="notice" />
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    <section class="panel">
      <h3>편성된 시나리오</h3>
      <table class="ds-table"><thead><tr><th>코드</th><th>시나리오</th><th>직무</th><th>판</th><th>상태</th></tr></thead>
        <tbody><tr v-for="i in d.items" :key="i.version_id"><td class="mono">{{ i.code }}</td><td>{{ i.title }}</td><td>{{ JOB_LABEL[i.job_family] }}</td><td class="mono">v{{ i.version_no }}</td><td><StatusBadge :value="i.display_status" /></td></tr></tbody></table>
    </section>
    <div class="cols" style="margin-top:16px">
      <section class="panel">
        <h3>배정</h3>
        <div class="toolbar"><label for="ss">세션</label><select id="ss" v-model="sessionId"><option v-for="x in d.sessions" :key="x.training_session_id" :value="x.training_session_id">{{ x.name }}</option></select>
          <input v-model="newSession" placeholder="새 세션명" aria-label="새 세션명" /><button class="ds-btn sm" :aria-disabled="!newSession.trim()" @click="newSession.trim() && addSession()">세션 추가</button></div>
        <div class="tlist"><label v-for="t in trainees" :key="t.user_id" class="ds-check"><input v-model="picked" type="checkbox" :value="t.user_id" :disabled="inSession.has(t.name)" />
          {{ t.name }} <span class="muted small">{{ t.job_family ? JOB_LABEL[t.job_family] : '-' }} · 배정 {{ t.assignments }}건</span>
          <span v-if="t.job_family && t.job_family !== d.job_family" class="ds-badge wait">직무 다름</span></label></div>
        <p v-if="mismatch" class="ds-inline-warn">과정 직무와 다른 직무의 신입사원 {{ mismatch }}명을 골랐습니다. 막지는 않지만 의도한 배정인지 확인하세요.</p>
        <div class="ds-btnbar" style="margin-top:8px"><ReasonButton kind="primary" :reason="assignReason" gate="" @click="assign">배정 저장 ({{ picked.length }}명)</ReasonButton></div>
      </section>
      <section class="panel">
        <h3>배정 현황</h3>
        <table class="ds-table"><thead><tr><th>신입사원</th><th>직무</th><th>이수</th><th>판정</th><th>발급</th><th>배정일</th></tr></thead>
          <tbody><tr v-for="a in d.assignments" :key="a.assignment_id"><td>{{ a.trainee }}</td><td>{{ a.job_family ? JOB_LABEL[a.job_family] : '-' }}</td><td>{{ a.done_scenarios }}/{{ a.total_scenarios }}</td>
            <td><StatusBadge :value="a.judgment_status === 'unmet' ? 'unmet' : a.judgment_status" /></td><td><StatusBadge :value="a.issue_status" /></td><td class="small">{{ fmtDate(a.assigned_at) }}</td></tr>
            <tr v-if="!d.assignments.length"><td colspan="6" class="empty">배정된 신입사원이 없습니다</td></tr></tbody></table>
      </section>
    </div>
  </div>
</template>
<style scoped>.tlist{display:grid;gap:4px;max-height:320px;overflow:auto;padding:4px;border:1px solid var(--border);border-radius:var(--r-md)}</style>
