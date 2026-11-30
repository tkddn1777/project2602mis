<script setup lang="ts">
// E1 전문가 검토 상세 (US7, T099·T100): 제출 내용·Rubric·연결 조문을 보고 점수를 확정하거나 이의를 유지·변경한다.
// 점수는 0~배점 정수, 근거 조문은 해당 단계에 연결된 조문만, 사유 필수. 먼저 확정한 쪽이 유효하고 나중 시도는 기존 결과를 보인다 (FR-063).
// 본인 실습·본인 신고 건은 확정 수단을 보이지 않는다(활성 역할과 무관, FR-002).
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, post, ApiError } from '../api/client'
import { JOB_LABEL, STEP_TYPE, fmtDate } from '../api/labels'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import CiteChip from '../components/CiteChip.vue'
import ClauseDrawer, { type Clause } from '../components/ClauseDrawer.vue'

interface Resolved { decision: string; score: number | null; reason: string; resolved_at: string; resolved_by_name: string }
interface D {
  item_kind: 'withheld' | 'appeal'; item_id: number; grading_id: number; job_family: string; occurred_at: string; own_case: boolean
  step: { step_no: number; step_type: string; rubric_criteria: string | null; rubric_max_score: number | null; situation_text: string | null }
  clauses: (Clause & { clause_id: number })[]; appeal: { note: string; filed_at: string } | null
  line: { score: number | null; line_status: string; deduction_reason: string | null; clause_code: string | null } | null
  submission: { choice: string | null; inputs: Record<string, string> } | null
  grading: { trainee: string; code: string; title: string; version_no: number; display_status: string } | null; resolved: Resolved | null
  rubricItems?: { criterion_id: number; item_no: number; label: string }[]
}
const route = useRoute()
const router = useRouter()
const kind = String(route.params.kind)
const id = Number(route.params.id)
const d = ref<D | null>(null)
const decision = ref<'keep' | 'change'>('keep')
const score = ref<number | null>(null)
const clauseId = ref<number | null>(null)
const reason = ref('')
// 2차 (FR-266, R2-6): 서술 확정 때 빠진 평가 기준 항목(선택)
const missing = ref<number[]>([])
const err = ref(''); const msg = ref('')
const existing = ref<Resolved | null>(null)
const drawer = ref<Clause | null>(null)
const load = async () => { d.value = await api<D>(`/expert-queue/${kind}/${id}`); clauseId.value = d.value.clauses[0]?.clause_id ?? null }
onMounted(() => load().catch((e) => { err.value = (e as Error).message }))

const needScore = computed(() => kind === 'withheld' || decision.value === 'change')
const max = computed(() => d.value?.step.rubric_max_score ?? 0)
const why = computed(() => {
  if (!d.value) return '불러오는 중'
  if (d.value.resolved || existing.value) return '이미 확정된 건입니다'
  if (d.value.own_case) return '본인의 실습이나 본인이 신고한 건은 확정할 수 없습니다'
  if (needScore.value) {
    if (score.value == null || !Number.isInteger(score.value) || score.value < 0) return '점수를 0 이상의 정수로 입력하세요'
    if (score.value > max.value) return `배점(${max.value}점)을 넘을 수 없습니다`
    if (!clauseId.value) return '근거 조문을 고르세요'
  }
  if (!reason.value.trim()) return '확정 사유를 입력하세요'
  return null
})
async function resolve() {
  err.value = ''; msg.value = ''
  const path = kind === 'withheld' ? `/grading-lines/${id}/resolution` : `/appeals/${id}/resolution`
  try {
    await post(path, { decision: kind === 'appeal' ? decision.value : undefined, score: needScore.value ? score.value : undefined, clauseId: needScore.value ? clauseId.value : undefined, reason: reason.value, missingCriterionIds: kind === 'withheld' && missing.value.length ? missing.value : undefined })
    msg.value = '확정했습니다. 신입사원의 채점 결과와 수료 판정에 반영됩니다.'
    await load()
  } catch (e) {
    const x = e as ApiError
    if (x.code === 'already_resolved') existing.value = (x.data.existing as Resolved) ?? null
    err.value = x.message
  }
}
const DECISION: Record<string, string> = { keep: '판정 유지', change: '점수 변경', score: '점수 확정' }
const shownResolved = computed(() => existing.value ?? d.value?.resolved ?? null)
</script>
<template>
  <div v-if="d" class="page">
    <p class="crumb"><router-link to="/expert/queue">전문가 검토</router-link> / {{ kind === 'withheld' ? '서술 평가 보류' : '판정 오류 이의' }} #{{ id }}</p>
    <div class="pagehead"><div>
      <h1>{{ d.grading?.title }} · 단계 {{ d.step.step_no }} <span class="ds-badge draft">{{ STEP_TYPE[d.step.step_type] }}</span></h1>
      <p class="lead"><span class="mono">{{ d.grading?.code }} v{{ d.grading?.version_no }}</span> · {{ JOB_LABEL[d.job_family] }} · 신입사원 {{ d.grading?.trainee }} · 발생 {{ fmtDate(d.occurred_at) }}</p></div>
      <StatusBadge v-if="d.grading" :value="d.grading.display_status" /></div>
    <p v-if="msg" class="okmsg" role="status">{{ msg }}</p>
    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
    <NoticeBlock v-if="d.own_case && !shownResolved" label="확정 불가" title="본인의 실습이거나 본인이 신고한 건입니다. 같은 직무의 다른 전문가가 확정합니다." />

    <div class="grid2">
      <section class="panel">
        <h3>업무 상황과 제출 내용</h3>
        <p class="small">{{ d.step.situation_text ?? '-' }}</p>
        <template v-if="d.submission">
          <p v-if="d.submission.choice"><span class="lbl">선택한 처리</span><br />{{ d.submission.choice }}</p>
          <dl class="kv"><template v-for="(v, k) in d.submission.inputs" :key="k"><dt>{{ k === 'answer' ? '서술 답안' : k }}</dt><dd>{{ v || '(빈 값)' }}</dd></template></dl>
        </template>
        <p v-else class="muted">제출 기록이 없습니다</p>
        <template v-if="d.appeal"><h3 style="margin-top:var(--sp-4)">이의 사유</h3><p class="small">{{ d.appeal.note }} <span class="muted">({{ fmtDate(d.appeal.filed_at) }})</span></p></template>
        <template v-if="d.line"><h3 style="margin-top:var(--sp-4)">현재 판정</h3>
          <p class="small"><StatusBadge :value="d.line.line_status" /> {{ d.line.score != null ? `${d.line.score} / ${max}점` : '점수 없음' }} · {{ d.line.deduction_reason ?? '감점 사유 없음' }}</p></template>
      </section>
      <section class="panel">
        <h3>채점 기준 (Rubric)</h3>
        <p class="small">{{ d.step.rubric_criteria ?? 'Rubric 미등록' }} · 배점 {{ max }}점</p>
        <h3>연결 조문</h3>
        <div class="chips"><CiteChip v-for="c in d.clauses" :key="c.clause_id" :code="c.clause_code" @open="drawer = c" /></div>

        <div v-if="shownResolved" class="okmsg" style="margin-top:var(--sp-4)"><b>확정 결과</b> · {{ DECISION[shownResolved.decision] ?? shownResolved.decision }}
          <template v-if="shownResolved.score != null"> {{ shownResolved.score }}점</template><br />
          <span class="small">{{ shownResolved.reason }} · {{ shownResolved.resolved_by_name }} · {{ fmtDate(shownResolved.resolved_at) }}</span></div>
        <form v-else-if="!d.own_case" class="resolve" @submit.prevent>
          <h3 style="margin-top:var(--sp-4)">{{ kind === 'withheld' ? '점수 확정' : '이의 처리' }}</h3>
          <div v-if="kind === 'appeal'" class="ds-btnbar" role="radiogroup" aria-label="처리 방법">
            <label class="ds-radio"><input v-model="decision" type="radio" value="keep" /> 판정 유지</label>
            <label class="ds-radio"><input v-model="decision" type="radio" value="change" /> 점수 변경</label>
          </div>
          <div v-if="needScore" class="formgrid">
            <div class="ds-field"><label for="sc">점수 (0~{{ max }})</label><input id="sc" v-model.number="score" class="ds-input" type="number" min="0" :max="max" step="1" /></div>
            <div class="ds-field"><label for="cl">근거 조문</label><select id="cl" v-model.number="clauseId" class="ds-select"><option v-for="c in d.clauses" :key="c.clause_id" :value="c.clause_id">§ {{ c.clause_code }}</option></select></div>
          </div>
          <fieldset v-if="kind === 'withheld' && d.rubricItems?.length" class="ds-field miss"><legend class="lbl">빠진 평가 기준 항목 (선택 · 신입사원 결과 화면에 표시)</legend>
            <label v-for="it in d.rubricItems" :key="it.criterion_id" class="ds-check"><input v-model="missing" type="checkbox" :value="it.criterion_id" /> {{ it.item_no }}. {{ it.label }}</label></fieldset>
          <div class="ds-field"><label for="rs">확정 사유 (필수)</label><textarea id="rs" v-model="reason" class="ta" rows="3" maxlength="500"></textarea></div>
          <div class="ds-btnbar"><ReasonButton kind="primary" :reason="why" @click="resolve">확정</ReasonButton><button type="button" class="ds-btn" @click="router.push('/expert/queue')">목록으로</button></div>
          <p class="muted small">확정은 되돌릴 수 없고 이력으로 남습니다. 다른 전문가가 먼저 확정하면 그 결과가 유효합니다.</p>
        </form>
      </section>
    </div>
    <ClauseDrawer :clause="drawer" :context="`${d.grading?.code} v${d.grading?.version_no} · 단계 ${d.step.step_no}`" @close="drawer = null" />
  </div>
  <div v-else class="page"><p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p><p v-else class="muted">불러오는 중…</p></div>
</template>
<style scoped>
.kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;font-size:14px;margin:0}
.kv dt{color:var(--text-3)}
.kv dd{margin:0;white-space:pre-wrap}
.resolve{display:grid;gap:var(--sp-3)}
</style>
