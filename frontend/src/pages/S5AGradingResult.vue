<script setup lang="ts">
// S5-A 채점 결과 (US4, UC_05): 본인 결과(전문가·관리자는 조회만). 항목별 점수·감점 사유·근거 조문.
// 모범 답안은 보이지 않는다. 미채점(G6)·보류(G7)는 점수 대신 차단 블록. 이의 신고는 단계 지정 + 10~500자, 결과당 1회, 확인 완료 전만 (FR-056~060).
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, post, ApiError, type GateInfo } from '../api/client'
import { EVALUATOR, JOB_LABEL, STEP_TYPE, TEST_MODE_LABEL, fmtDate } from '../api/labels'
import GateBlock from '../components/GateBlock.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import CiteChip from '../components/CiteChip.vue'
import ClauseDrawer, { type Clause } from '../components/ClauseDrawer.vue'

interface Line { line_id: number; step_id: number; step_no: number; step_type: string; task_name: string; rubric_criteria: string | null; rubric_max_score: number; evaluator: string; line_status: string; original_status: string | null
  score: number | null; original_score: number | null; deduction_reason: string | null; original_reason: string | null; expert_confirmed: number; clause_code: string | null; clause_body: string | null; confirmed_at: string | null
  missingCriteria?: { itemNo: number; label: string }[]; criteriaItemized?: boolean }
interface G {
  grading_id: number; run_id: number; mission_no: number; submitted_at: string; confirmed_at: string | null; grading_status: string; display_status: string; trainee: string
  code: string; title: string; job_family: string; version_no: number; viewer: string; lines: Line[]; steps: { step_id: number; step_no: number; step_type: string; has_rubric: number }[]
  appeal: { appeal_id: number; step_no: number; note: string; filed_at: string; decision: string | null; score: number | null; reason: string | null; resolved_at: string | null } | null
  events: { event_id: number; gate_code: string; detail: string; raised_at: string; cleared_at: string | null }[]
  objective: { score: number; max: number }; narrative: { score: number; max: number; withheld: boolean }
  // 2차 (FR-261~265): 기준값은 서버(completion_criteria)에서만 받는다
  testMode: boolean; criteria: { pct: number; decidedBy: string; decidedAt: string } | null
  rate: { mission: number | null; scenario: number | null; scenarioComplete: boolean; missionsTotal: number; verdict: 'met' | 'unmet' | 'pending'; pendingReason: string | null }
}
const route = useRoute()
const id = Number(route.params.id)
const g = ref<G | null>(null)
const err = ref(''); const msg = ref('')
const gate = ref<GateInfo | null>(null)
const openAppeal = ref(false)
const stepId = ref<number | null>(null)
const note = ref('')
const drawer = ref<Clause | null>(null)
const load = async () => { g.value = await api<G>(`/mission-gradings/${id}`) }
onMounted(() => load().catch((e) => { err.value = (e as Error).message }))

const owner = computed(() => g.value?.viewer === 'owner')
const ungraded = computed(() => g.value?.grading_status === 'ungraded_g6')
const openG6 = computed(() => g.value?.events.find((e) => e.gate_code === 'G6' && !e.cleared_at))
const appealReason = computed(() => {
  if (!g.value) return '불러오는 중'
  if (ungraded.value) return '미채점 결과는 신고할 수 없습니다'
  if (g.value.confirmed_at) return '확인 완료 후에는 신고할 수 없습니다'
  if (g.value.appeal) return '이미 신고했습니다 (결과당 1회)'
  return null
})
const confirmReason = computed(() => ungraded.value ? '미채점 결과는 확인 대상이 아닙니다' : g.value?.confirmed_at ? '이미 확인했습니다' : g.value?.display_status === 'appeal_pending' ? '이의 검토가 끝난 뒤 확인하세요' : null)
async function act(fn: () => Promise<unknown>, ok: string) {
  err.value = ''; msg.value = ''; gate.value = null
  try { await fn(); msg.value = ok; await load() } catch (e) { const x = e as ApiError; if (x.gate) gate.value = x.gate; else err.value = x.message }
}
const confirm = () => act(() => post(`/mission-gradings/${id}/confirm`), '결과 확인을 완료했습니다.')
const submitAppeal = () => act(async () => { await post(`/mission-gradings/${id}/appeal`, { stepId: stepId.value, note: note.value }); openAppeal.value = false; note.value = '' },
  '판정 오류 신고를 접수했습니다. 담당 직무 전문가가 유지 또는 변경으로 처리합니다. 처리 전까지 점수는 확정이 아닙니다.')
const noteLen = computed(() => note.value.trim().length)
const DECISION: Record<string, string> = { keep: '판정 유지', change: '점수 변경', score: '점수 확정' }
const VERDICT_TEXT = { met: '충족', unmet: '미달', pending: '판정 전' } as const
const pct = (n: number | null | undefined) => (n == null ? '-' : `${Number(n.toFixed(2))}%`)
const shownRate = computed(() => (g.value ? (g.value.rate.missionsTotal > 1 ? g.value.rate.scenario : g.value.rate.mission ?? g.value.rate.scenario) : null))
</script>
<template>
  <div v-if="g" class="page">
    <p class="crumb"><router-link :to="owner ? '/gradings' : g.viewer === 'admin' ? '/admin/gradings' : '/expert/queue'">채점 결과</router-link> / #{{ g.grading_id }}</p>
    <div class="pagehead">
      <div><h1>{{ g.title }} · 미션 {{ g.mission_no }}</h1>
        <p class="lead"><span class="mono">{{ g.code }} v{{ g.version_no }}</span> · {{ JOB_LABEL[g.job_family] }} · {{ g.trainee }} · 제출 {{ fmtDate(g.submitted_at) }} · 당시 판의 배점·조문 기준</p></div>
      <span class="chips"><span v-if="g.testMode" class="ds-badge wait">{{ TEST_MODE_LABEL }}</span><StatusBadge :value="g.display_status" /></span>
    </div>
    <!-- 2차 (FR-261~265, R2-6): 점수 요약보다 위에 수료 기준 대비 -->
    <section v-if="g.criteria" class="criteria" :data-verdict="g.rate.verdict" aria-label="수료 기준 대비">
      <p class="headline">수료 기준 {{ g.criteria.pct }}% 대비 현재 객관 득점률 {{ pct(shownRate) }} · <b>{{ VERDICT_TEXT[g.rate.verdict] }}</b></p>
      <p v-if="g.rate.verdict === 'pending'" class="small">판정 전 사유: {{ g.rate.pendingReason }}</p>
      <p v-if="g.rate.missionsTotal > 1" class="small">이 미션 {{ pct(g.rate.mission) }} · 시나리오 전체 {{ pct(g.rate.scenario) }} — 수료 판정은 시나리오 전체 득점률로 합니다.</p>
      <p class="small muted">객관 득점률은 분기·입력 폼 점수만 셉니다(서술 점수 제외). 참고 표시이며, 최종 수료는 과정 전체 판정(모든 시나리오 이수·미확정 0건 포함)으로 정합니다.</p>
    </section>
    <p v-if="msg" class="okmsg" role="status">{{ msg }}</p>
    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
    <GateBlock v-if="gate" :gate="gate" />

    <NoticeBlock v-if="ungraded" label="미채점 G6" :title="`Rubric(채점 기준)이 등록되지 않은 단계가 있어 이 미션은 채점하지 않았습니다.`">
      {{ openG6?.detail }} · 부분 채점은 하지 않습니다. 관리자가 담당 전문가에게 Rubric 등록을 요청하고, 등록 후 재실습하면 채점됩니다.</NoticeBlock>
    <template v-else>
      <div class="tiles" style="margin-bottom:var(--sp-4)">
        <div class="tile"><div class="n">{{ g.objective.score }} <span class="muted small">/ {{ g.objective.max }}</span></div><div class="l">객관 항목 (분기·입력 폼, 규칙 채점)</div></div>
        <div class="tile"><div class="n">{{ g.narrative.withheld ? '보류' : g.narrative.max ? `${g.narrative.score}` : '-' }} <span v-if="g.narrative.max" class="muted small">/ {{ g.narrative.max }}</span></div><div class="l">서술 항목 (AI 보조 평가)</div></div>
        <div class="tile"><div class="n">{{ g.confirmed_at ? '완료' : '미확인' }}</div><div class="l">결과 확인 {{ g.confirmed_at ? fmtDate(g.confirmed_at) : '' }}</div></div>
      </div>
      <NoticeBlock v-if="g.narrative.withheld" tone="wait" label="평가 보류 G7" title="서술 항목의 AI 보조 평가가 보류되어 담당 직무 전문가가 점수를 확정합니다. 그 전까지 점수는 확정이 아닙니다." />
      <NoticeBlock v-if="g.display_status === 'appeal_pending'" tone="wait" label="이의 검토 대기" title="판정 오류 신고를 담당 직무 전문가가 검토 중입니다. 처리 결과는 이 화면에 표시됩니다." />
    </template>

    <div class="section-title"><h2>항목별 결과</h2><span>모범 답안은 표시하지 않습니다 · 근거 조문을 눌러 원문을 확인하세요</span></div>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>단계</th><th>업무</th><th>채점</th><th>상태</th><th>점수</th><th>감점 사유</th><th>근거</th></tr></thead>
      <tbody>
        <tr v-for="l in g.lines" :key="l.line_id">
          <td class="mono">{{ l.step_no }} <span class="ds-badge draft">{{ STEP_TYPE[l.step_type] }}</span></td>
          <td>{{ l.task_name }}<div v-if="l.rubric_criteria" class="muted small">기준: {{ l.rubric_criteria }}</div></td>
          <td class="small">{{ EVALUATOR[l.evaluator] ?? l.evaluator }}<div v-if="l.expert_confirmed" class="ds-badge done">전문가 확정</div></td>
          <td><StatusBadge :value="l.line_status" /></td>
          <td>{{ l.line_status === 'scored' ? `${l.score} / ${l.rubric_max_score}` : `- / ${l.rubric_max_score}` }}
            <div v-if="l.expert_confirmed && l.original_score != null && l.original_score !== l.score" class="muted small">원 점수 {{ l.original_score }}</div></td>
          <td class="small"><template v-if="!l.missingCriteria?.length">{{ l.deduction_reason ?? (l.line_status === 'scored' ? '감점 없음' : '-') }}</template>
            <ul v-if="l.missingCriteria?.length" class="miss" aria-label="빠진 평가 기준"><li v-for="m in l.missingCriteria" :key="m.itemNo">빠진 기준 {{ m.itemNo }}: {{ m.label }}</li></ul>
            <div v-else-if="l.step_type === 'narrative' && l.criteriaItemized === false && l.score != null && l.score < l.rubric_max_score" class="muted">이 판은 평가 기준이 항목으로 나뉘어 있지 않습니다</div></td>
          <td><CiteChip v-if="l.clause_code" :code="l.clause_code" @open="drawer = { clause_code: l.clause_code!, body: l.clause_body ?? '' }" /></td>
        </tr>
        <tr v-if="!g.lines.length"><td colspan="7" class="empty">{{ ungraded ? '미채점 미션입니다' : '채점 항목이 없습니다' }}</td></tr>
      </tbody>
    </table></div>

    <template v-if="g.appeal">
      <div class="section-title"><h2>판정 오류 신고</h2><span>{{ fmtDate(g.appeal.filed_at) }} 접수 · 단계 {{ g.appeal.step_no }}</span></div>
      <div class="panel"><p style="margin:0 0 6px">{{ g.appeal.note }}</p>
        <p v-if="g.appeal.resolved_at" class="small" style="margin:0"><span class="ds-badge done">{{ DECISION[g.appeal.decision ?? ''] ?? g.appeal.decision }}</span>
          <template v-if="g.appeal.score != null"> {{ g.appeal.score }}점</template> · {{ g.appeal.reason }} · {{ fmtDate(g.appeal.resolved_at) }}</p>
        <p v-else class="small muted" style="margin:0">담당 직무 전문가의 처리를 기다리는 중입니다.</p></div>
    </template>

    <div v-if="owner" class="ds-btnbar" style="margin-top:var(--sp-4)">
      <ReasonButton kind="primary" :reason="confirmReason" @click="confirm">결과 확인 완료</ReasonButton>
      <ReasonButton :reason="appealReason" @click="openAppeal = true; stepId = g.lines[0]?.step_id ?? null">판정 오류 신고</ReasonButton>
      <router-link to="/runs" class="ds-btn quiet">재실습하러 가기</router-link>
    </div>
    <div v-if="openAppeal" class="panel" style="margin-top:var(--sp-3)">
      <h3>판정 오류 신고 (결과당 1회)</h3>
      <div class="formgrid">
        <div class="ds-field"><label for="ap-step">신고할 단계</label>
          <select id="ap-step" v-model.number="stepId" class="ds-select"><option v-for="l in g.lines" :key="l.step_id" :value="l.step_id">단계 {{ l.step_no }} · {{ l.task_name }}</option></select></div>
      </div>
      <div class="ds-field"><label for="ap-note">사유 (10~500자)</label>
        <textarea id="ap-note" v-model="note" class="ta" rows="4" maxlength="500" :aria-invalid="noteLen > 0 && noteLen < 10"></textarea>
        <span class="ds-help">{{ noteLen }} / 500자 · 처리된 신고는 다시 신고할 수 없습니다</span></div>
      <div class="ds-btnbar"><ReasonButton kind="primary" :reason="!stepId ? '단계를 고르세요' : noteLen < 10 || noteLen > 500 ? '사유를 10~500자로 입력하세요' : null" @click="submitAppeal">신고 접수</ReasonButton>
        <button class="ds-btn" @click="openAppeal = false">취소</button></div>
    </div>

    <template v-if="g.events.length">
      <div class="section-title"><h2>통제 기록</h2><span>차단 발생·해제 사유는 보존됩니다</span></div>
      <ul class="worklist"><li v-for="e in g.events" :key="e.event_id"><span><span class="ds-badge" :class="e.cleared_at ? 'done' : 'block'">{{ e.gate_code }}</span> {{ e.detail }}</span>
        <span class="muted small">{{ fmtDate(e.raised_at) }}{{ e.cleared_at ? ' → 해소 ' + fmtDate(e.cleared_at) : ' · 해소 전' }}</span></li></ul>
    </template>
    <ClauseDrawer :clause="drawer" :context="`${g.code} v${g.version_no} · 미션 ${g.mission_no}`" @close="drawer = null" />
  </div>
  <div v-else class="page"><p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p><p v-else class="muted">불러오는 중…</p></div>
</template>
<style scoped>
.criteria{border:1px solid var(--border);border-left:4px solid var(--border-strong);border-radius:var(--r-md);padding:var(--sp-3) var(--sp-4);margin:0 0 var(--sp-4);background:var(--surface)}
.criteria[data-verdict="met"]{border-left-color:var(--ok-fg);background:var(--ok-bg)}
.criteria[data-verdict="unmet"]{border-left-color:var(--wait-fg);background:var(--wait-bg)}
.criteria p{margin:0 0 4px}
.criteria .headline{font-size:16px}
.miss{margin:4px 0 0;padding-left:16px}
</style>
