<script setup lang="ts">
// S5-B 채점 관리 (US4, admin): 예외 건(미채점 G6·이의 대기·서술 보류 G7)만 마스킹 이름으로 조회한다.
// 관리자가 할 수 있는 일은 조회와 Rubric 등록 요청뿐이다. 점수 확정·게이트 해제 수단은 없다 (원칙 II, FR-043).
import { computed, onMounted, ref } from 'vue'
import { api, post } from '../api/client'
import { JOB_LABEL, fmtDate } from '../api/labels'
import StatusBadge from '../components/StatusBadge.vue'
import ReasonButton from '../components/ReasonButton.vue'
interface Row { grading_id: number; trainee: string; code: string; title: string; job_family: string; version_no: number; display_status: string; submitted_at: string; occurred_at: string; g6_event_id: number | null; rubric_requested: number; delayed: boolean }
const rows = ref<Row[]>([])
const filter = ref('')
const msg = ref(''); const err = ref('')
const load = async () => { rows.value = await api<Row[]>('/admin/gradings') }
onMounted(() => load().catch((e) => { err.value = (e as Error).message }))
const shown = computed(() => rows.value.filter((r) => !filter.value || r.display_status === filter.value))
const count = (s: string) => rows.value.filter((r) => r.display_status === s).length
async function request(r: Row) {
  msg.value = ''; err.value = ''
  try { await post(`/evidence/${r.g6_event_id}/requests`); msg.value = `${r.code} Rubric 등록을 ${JOB_LABEL[r.job_family]} 직무 전문가에게 요청했습니다. 전문가의 작업 목록 맨 위에 올라갑니다.`; await load() }
  catch (e) { err.value = (e as Error).message }
}
</script>
<template>
  <div class="page">
    <h1>채점 관리</h1>
    <p class="lead">채점이 끝나지 않은 예외 건만 보입니다. 관리자는 조회와 Rubric 등록 요청만 할 수 있고, 점수는 담당 직무 전문가만 확정합니다.</p>
    <div class="tiles" style="margin-bottom:var(--sp-4)">
      <button class="tile" :aria-pressed="filter === ''" @click="filter = ''"><div class="n">{{ rows.length }}</div><div class="l">전체 예외 건</div></button>
      <button class="tile" :aria-pressed="filter === 'ungraded_g6'" @click="filter = 'ungraded_g6'"><div class="n">{{ count('ungraded_g6') }}</div><div class="l">미채점 G6 (Rubric 미등록)</div></button>
      <button class="tile" :aria-pressed="filter === 'appeal_pending'" @click="filter = 'appeal_pending'"><div class="n">{{ count('appeal_pending') }}</div><div class="l">이의 검토 대기</div></button>
      <button class="tile" :aria-pressed="filter === 'narrative_withheld_g7'" @click="filter = 'narrative_withheld_g7'"><div class="n">{{ count('narrative_withheld_g7') }}</div><div class="l">서술 평가 보류 G7</div></button>
    </div>
    <p v-if="msg" class="okmsg" role="status">{{ msg }}</p>
    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>#</th><th>신입사원</th><th>시나리오</th><th>직무</th><th>상태</th><th>발생</th><th>지연</th><th>조치</th></tr></thead>
      <tbody>
        <tr v-for="r in shown" :key="r.grading_id" :class="{ hl: r.delayed }">
          <td class="mono">{{ r.grading_id }}</td><td>{{ r.trainee }}</td><td><span class="mono">{{ r.code }} v{{ r.version_no }}</span> {{ r.title }}</td><td>{{ JOB_LABEL[r.job_family] }}</td>
          <td><StatusBadge :value="r.display_status" /></td><td class="small">{{ fmtDate(r.occurred_at) }}</td>
          <td><span v-if="r.delayed" class="ds-badge block">3영업일 초과</span><span v-else class="muted small">-</span></td>
          <td class="ds-btnbar">
            <router-link :to="`/gradings/${r.grading_id}`" class="ds-btn sm quiet">조회</router-link>
            <ReasonButton v-if="r.display_status === 'ungraded_g6'" size="sm" :reason="r.rubric_requested ? '이미 요청했습니다' : !r.g6_event_id ? '게이트 기록 없음' : null" @click="request(r)">Rubric 등록 요청</ReasonButton>
          </td>
        </tr>
        <tr v-if="!shown.length"><td colspan="8" class="empty">해당하는 예외 건이 없습니다</td></tr>
      </tbody>
    </table></div>
  </div>
</template>
<style scoped>
button.tile{text-align:left;cursor:pointer;font:inherit;color:inherit}
button.tile[aria-pressed="true"]{border-color:var(--primary);background:var(--primary-soft)}
</style>
