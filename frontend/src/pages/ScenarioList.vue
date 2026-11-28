<script setup lang="ts">
// 시나리오 목록과 판 상태 (US2). 전문가는 담당 직무만 보고, 새 시나리오와 새 판 초안을 만든다
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, post } from '../api/client'
import { JOB_LABEL, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import StatusBadge from '../components/StatusBadge.vue'
import ReasonButton from '../components/ReasonButton.vue'
interface Row { version_id: number; scenario_id: number; code: string; title: string; job_family: string; version_no: number; display_status: string; step_count: number; linked_step_count: number; selected_task_count: number; run_count: number; created_by: string; published_at: string | null; created_at: string }
const s = useSession()
const router = useRouter()
const rows = ref<Row[]>([])
const show = ref(false)
const form = ref({ code: '', title: '', jobFamily: '' })
const err = ref('')
const job = ref('')
onMounted(async () => { rows.value = await api('/scenarios'); form.value.jobFamily = s.me?.expertJobs[0] ?? '' })
const author = computed(() => s.can('scenario.author'))
const shown = computed(() => rows.value.filter((r) => !job.value || r.job_family === job.value))
const latestOf = (sid: number) => rows.value.filter((r) => r.scenario_id === sid).sort((a, b) => b.version_no - a.version_no)[0]
async function create() {
  err.value = ''
  try { const r = await post<{ versionId: number }>('/scenarios', form.value); router.push(`/authoring/${r.versionId}`) } catch (e) { err.value = (e as Error).message }
}
async function newVersion(r: Row) {
  try { const x = await post<{ versionId: number; existing: boolean }>(`/scenarios/${r.scenario_id}/versions`); router.push(`/authoring/${x.versionId}`) } catch (e) { err.value = (e as Error).message }
}
</script>
<template>
  <div class="page">
    <div class="pagehead"><div><h1>시나리오</h1><p class="lead">직무별 분기형 시나리오와 판(版)입니다. 게시된 판은 바꿀 수 없고, 고치려면 새 판 초안을 만듭니다.
      <template v-if="s.me?.activeRole === 'expert'"> 담당 직무({{ s.me.expertJobs.map((j) => JOB_LABEL[j]).join('·') }})의 시나리오만 보입니다.</template></p></div>
      <button v-if="author" class="ds-btn primary" @click="show = !show">새 시나리오</button></div>
    <section v-if="show" class="panel" style="margin-bottom:16px">
      <h3>새 시나리오 (v1 초안)</h3>
      <div class="formgrid">
        <div class="ds-field"><label for="sc">코드</label><input id="sc" v-model="form.code" class="ds-input" placeholder="PAY-005" /></div>
        <div class="ds-field"><label for="st">시나리오명</label><input id="st" v-model="form.title" class="ds-input" /></div>
        <div class="ds-field"><label for="sj">직무</label><select id="sj" v-model="form.jobFamily" class="ds-select"><option v-for="j in s.me?.expertJobs" :key="j" :value="j">{{ JOB_LABEL[j] }}</option></select></div>
      </div>
      <p class="muted small">같은 직무의 최신 게시 판에 있는 클론 화면 정의를 템플릿으로 복사합니다.</p>
      <div class="ds-btnbar"><ReasonButton kind="primary" :reason="!/^[A-Z]{2,5}-\d{3}$/.test(form.code) ? '코드는 PAY-005 형식입니다' : !form.title.trim() ? '시나리오명을 입력하세요' : null" @click="create">만들기</ReasonButton></div>
    </section>
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    <div class="toolbar"><label for="jf">직무</label><select id="jf" v-model="job"><option value="">전체</option><option v-for="(l, k) in JOB_LABEL" :key="k" :value="k">{{ l }}</option></select>
      <router-link to="/sop" class="ds-btn quiet sm">SOP 조문 보기</router-link></div>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>코드</th><th>시나리오</th><th>직무</th><th>판</th><th>상태</th><th>조문 연결</th><th>업무</th><th>실습</th><th>작성</th><th>게시</th><th></th></tr></thead>
      <tbody><tr v-for="r in shown" :key="r.version_id">
        <td class="mono">{{ r.code }}</td><td><router-link :to="`/authoring/${r.version_id}`">{{ r.title }}</router-link></td><td>{{ JOB_LABEL[r.job_family] }}</td>
        <td class="mono">v{{ r.version_no }}</td><td><StatusBadge :value="r.display_status" /></td>
        <td><StatusBadge :value="1" :text="`${r.linked_step_count}/${r.step_count} 단계`" :tone="r.step_count && r.linked_step_count < r.step_count ? 'block' : 'done'" /></td>
        <td>{{ r.selected_task_count }}건</td><td>{{ r.run_count }}</td><td class="small">{{ r.created_by }}</td><td class="small">{{ fmtDate(r.published_at) }}</td>
        <td><button v-if="author && latestOf(r.scenario_id)?.version_id === r.version_id && r.display_status === 'published'" class="ds-btn sm" @click="newVersion(r)">새 판 만들기</button></td>
      </tr><tr v-if="!shown.length"><td colspan="11" class="empty">시나리오가 없습니다</td></tr></tbody>
    </table></div>
  </div>
</template>
