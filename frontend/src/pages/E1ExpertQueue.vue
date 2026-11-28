<script setup lang="ts">
// E1 전문가 검토 큐 (US7, T100): 담당 직무(여러 직무면 합집합)의 서술 평가 보류(G7)와 판정 오류 이의.
// 3영업일 초과 건은 '지연'으로 맨 위. 자동 부여·재배정 없음. 본인 실습·본인 신고 건은 확정할 수 없음을 글자로 표시 (FR-002, FR-057, FR-063).
import { computed, onMounted, ref } from 'vue'
import { api } from '../api/client'
import { JOB_LABEL, STEP_TYPE, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
interface Q { item_kind: 'withheld' | 'appeal'; item_id: number; grading_id: number; step_no: number; step_type: string; rubric_max_score: number | null; trainee: string; code: string; title: string; version_no: number; job_family: string; occurred_at: string; delayed: boolean; own_case: boolean }
const s = useSession()
const rows = ref<Q[] | null>(null)
const kind = ref('')
const err = ref('')
onMounted(async () => { try { rows.value = await api<Q[]>('/expert-queue') } catch (e) { err.value = (e as Error).message } })
const shown = computed(() => (rows.value ?? []).filter((r) => !kind.value || r.item_kind === kind.value))
const KIND: Record<string, string> = { withheld: '서술 평가 보류 G7', appeal: '판정 오류 이의' }
</script>
<template>
  <div class="page">
    <h1>전문가 검토</h1>
    <p class="lead">담당 직무 <b>{{ s.me?.expertJobs.map((j) => JOB_LABEL[j]).join('·') || '없음' }}</b>의 보류·이의 건입니다. 먼저 확정한 결과가 유효하며, 3영업일을 넘긴 건은 지연으로 맨 위에 표시됩니다.</p>
    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
    <p v-if="s.me && !s.me.expertJobs.length" class="ds-inline-warn" role="alert">담당 직무가 지정되지 않아 검토할 건이 없습니다. IT 담당자에게 직무 지정을 요청하세요.</p>
    <div class="toolbar"><label for="qk">구분</label>
      <select id="qk" v-model="kind"><option value="">전체 ({{ rows?.length ?? 0 }})</option><option value="withheld">서술 평가 보류</option><option value="appeal">판정 오류 이의</option></select>
      <span class="muted small">지연 {{ (rows ?? []).filter((r) => r.delayed).length }}건</span></div>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>구분</th><th>시나리오</th><th>단계</th><th>신입사원</th><th>직무</th><th>발생</th><th>지연</th><th></th></tr></thead>
      <tbody>
        <tr v-for="r in shown" :key="r.item_kind + r.item_id" :class="{ hl: r.delayed }">
          <td><span class="ds-badge wait">{{ KIND[r.item_kind] }}</span></td>
          <td><span class="mono">{{ r.code }} v{{ r.version_no }}</span> {{ r.title }}</td>
          <td>{{ r.step_no }} · {{ STEP_TYPE[r.step_type] }}<span v-if="r.rubric_max_score" class="muted small"> ({{ r.rubric_max_score }}점)</span></td>
          <td>{{ r.trainee }}</td><td>{{ JOB_LABEL[r.job_family] }}</td><td class="small">{{ fmtDate(r.occurred_at) }}</td>
          <td><span v-if="r.delayed" class="ds-badge block">지연</span><span v-else class="muted small">-</span></td>
          <td><router-link :to="`/expert/queue/${r.item_kind}/${r.item_id}`" class="ds-btn sm" :class="{ primary: !r.own_case }">{{ r.own_case ? '열람 (본인 건)' : '검토' }}</router-link></td>
        </tr>
        <tr v-if="rows && !shown.length"><td colspan="8" class="empty">검토할 건이 없습니다</td></tr>
      </tbody>
    </table></div>
  </div>
</template>
