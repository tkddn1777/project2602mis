<script setup lang="ts">
// 과정 목록과 새 과정 (US5, T108). 게시된 현재 판만 편성할 수 있고 교육 기간·일정 항목은 두지 않는다 (FR-030)
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, post } from '../api/client'
import { JOB_LABEL, fmtDate } from '../api/labels'
import StatusBadge from '../components/StatusBadge.vue'
import ReasonButton from '../components/ReasonButton.vue'
interface Row { curriculum_id: number; name: string; job_family: string; scenario_count: number; scenarios: string; stale_items: number; session_count: number; assigned: number; created_by: string; created_at: string }
interface Opt { versions: { version_id: number; version_no: number; code: string; title: string; job_family: string }[] }
const router = useRouter()
const rows = ref<Row[]>([])
const opts = ref<Opt | null>(null)
const show = ref(false)
const form = ref({ name: '', jobFamily: 'payroll', versionIds: [] as number[] })
const err = ref('')
onMounted(async () => { [rows.value, opts.value] = await Promise.all([api<Row[]>('/curricula'), api<Opt>('/curricula-options')]) })
const reason = computed(() => !form.value.name.trim() ? '과정명을 입력하세요' : !form.value.versionIds.length ? '시나리오를 1개 이상 고르세요' : null)
async function create() { err.value = ''; try { const r = await post<{ curriculumId: number }>('/curricula', form.value); router.push(`/curricula/${r.curriculumId}`) } catch (e) { err.value = (e as Error).message } }
</script>
<template>
  <div class="page">
    <div class="pagehead"><div><h1>과정 편성 · 수료</h1><p class="lead">게시된 시나리오 판으로 직무별 과정을 편성하고 신입사원을 배정합니다. 과정마다 성과·수료 화면이 있습니다.</p></div>
      <button class="ds-btn primary" @click="show = !show">새 과정</button></div>
    <section v-if="show && opts" class="panel" style="margin-bottom:16px">
      <h3>새 과정</h3>
      <div class="formgrid"><div class="ds-field"><label for="cn">과정명</label><input id="cn" v-model="form.name" class="ds-input" /></div>
        <div class="ds-field"><label for="cj">직무</label><select id="cj" v-model="form.jobFamily" class="ds-select"><option v-for="(l, k) in JOB_LABEL" :key="k" :value="k">{{ l }}</option></select></div></div>
      <p class="muted small">현재 게시 판만 표시합니다. 다른 직무의 시나리오도 넣을 수 있습니다.</p>
      <div class="chips"><label v-for="o in opts.versions" :key="o.version_id" class="ds-check"><input v-model="form.versionIds" type="checkbox" :value="o.version_id" /> {{ o.code }} {{ o.title }} v{{ o.version_no }} <span class="muted">({{ JOB_LABEL[o.job_family] }})</span></label></div>
      <div class="ds-btnbar" style="margin-top:8px"><ReasonButton kind="primary" :reason="reason" @click="create">만들기</ReasonButton></div>
      <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    </section>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>과정</th><th>직무</th><th>시나리오(판)</th><th>상태</th><th>세션</th><th>배정</th><th>만든 사람</th><th></th></tr></thead>
      <tbody><tr v-for="r in rows" :key="r.curriculum_id">
        <td><router-link :to="`/curricula/${r.curriculum_id}`">{{ r.name }}</router-link></td><td>{{ JOB_LABEL[r.job_family] }}</td><td class="small">{{ r.scenarios }}</td>
        <td><StatusBadge :value="1" :text="r.stale_items ? `이전 판 ${r.stale_items}건 · 배정 차단(H3)` : '현재 게시 판'" :tone="r.stale_items ? 'block' : 'done'" /></td>
        <td>{{ r.session_count }}</td><td>{{ r.assigned }}명</td><td class="small">{{ r.created_by }} · {{ fmtDate(r.created_at) }}</td>
        <td><router-link :to="`/curricula/${r.curriculum_id}/completion`" class="ds-btn sm">성과·수료</router-link></td>
      </tr></tbody>
    </table></div>
  </div>
</template>
