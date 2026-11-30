<script setup lang="ts">
// S4 모의 실습 (US1, T084~T087, UC_03·UC_04): 왼쪽 클론 프레임, 오른쪽 디지털 사수(3:2).
// - 실습은 시작한 판·데이터셋에 고정된다. 새 판이 있어도 시작한 판으로 이어 하고 그 판으로 채점된다 (FR-033, FR-049).
// - 단계 제출은 서버가 같은 규칙으로 다시 검증하고 위반이면 G4 로 거부한다. 다음 단계는 제출 후에만 열린다 (FR-046~048).
// - AI 피드백은 연결 조문을 인용할 때만 문장을 보이고, 불일치(G5)·시간 초과면 조문 원문만 보인다 (원칙 I, FR-051~054).
// - 2차: 오답 세 줄(내 답·조문 기준·차이)과 출처(FR-221~227), 질문 답변은 판정 없이(FR-231), 진행 표시는 규칙 판정(FR-241~245),
//   대상 레코드 자동 선택·재표시(FR-251~255), 시도 뒤에만 오류 모양(FR-281~284), 시험 메뉴는 권한 있는 역할만(FR-211), 선택지 접근 이름(FR-301).
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, post, ApiError, type GateInfo } from '../api/client'
import { JOB_LABEL, SOURCE_LABEL, STEP_TYPE, TEST_MODE_LABEL, fmtDate } from '../api/labels'
import CloneFrame, { type Screen } from '../clone/CloneFrame.vue'
import ProgressRail, { type RailItem } from '../components/ProgressRail.vue'
import GateBlock from '../components/GateBlock.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import CiteChip from '../components/CiteChip.vue'
import ClauseDrawer, { type Clause } from '../components/ClauseDrawer.vue'

interface Choice { choice_id: number; label: string; next_step_no: number | null; is_terminal: number }
interface Step { step_id: number; step_no: number; mission_no: number; step_type: 'branch' | 'form' | 'narrative'; task_name: string; situation_text: string | null; clone_screen_key: string | null; rubric_max_score: number | null; clauses: Clause[]; choices: Choice[] }
interface Line { text: string; source: 'expert' | 'ai' }
interface Turn { turn_id: number | null; turn_no: number | null; turn_kind: string; question_text: string | null; outcome: string; is_correct: boolean | null; guide_text: string | null; next_action_text: string | null
  my_answer: string | null; criterion: Line | null; gap: Line | null; answer: string | null; test_llm_mode: string | null; legacy: boolean; clauses: Clause[]; gate: GateInfo | null; ms?: number }
type Verdict = 'correct' | 'incorrect' | 'submitted' | 'none'
interface StepState { attempt_count: number; last_attempt_id: number; choice_id: number | null; inputs: Record<string, string>; errors: { field_key: string; error_code: string; message: string }[]; feedback: Turn[]; verdict: Verdict }
interface RunData {
  run: { run_id: number; version_no: number; current_version_no: number | null; newerVersionAvailable: boolean; started_at: string; ended_at: string | null; end_kind: string | null; testMode: boolean }
  version: { code: string; title: string; job_family: string; missions: { mission_id: number; mission_no: number; steps: Step[] }[]; clone_screens: Screen[] }
  dataset: Record<string, string>[]; progress: { path: number[]; currentStepId: number | null; complete: boolean }
  steps: Record<number, StepState>; gradings: { grading_id: number; mission_no: number; display_status: string }[]; errorMessages: Record<string, string>; testLlm: boolean
  missions: { missionNo: number; targetRecordNo: number | null; targetNotice: string | null }[]; recall: Record<number, { label: string; value: string }[]>; canUseTestLlm: boolean
}

const route = useRoute()
const router = useRouter()
const runId = Number(route.params.runId)
const d = ref<RunData | null>(null)
const sel = ref<number | null>(null)
const values = ref<Record<string, string>>({})
const fieldErr = ref<Record<string, string>>({})
const choiceId = ref<number | null>(null)
const gate = ref<GateInfo | null>(null)
const err = ref(''); const msg = ref('')
const busy = ref(false)
const question = ref('')
const llmMode = ref('')
const recIdx = ref(0)
const drawer = ref<Clause | null>(null)
const confirmAbort = ref(false)

const allSteps = computed(() => d.value?.version.missions.flatMap((m) => m.steps) ?? [])
const step = computed(() => allSteps.value.find((s) => s.step_id === sel.value) ?? null)
const state = computed(() => (sel.value ? d.value?.steps[sel.value] : undefined))
const ended = computed(() => !!d.value?.run.ended_at)
const isCurrent = computed(() => !!step.value && d.value?.progress.currentStepId === step.value.step_id)
const editable = computed(() => !ended.value && !!step.value && (isCurrent.value || d.value!.progress.path.includes(step.value.step_id)))
const screen = computed(() => d.value?.version.clone_screens.find((c) => c.screen_key === step.value?.clone_screen_key) ?? null)
const record = computed(() => d.value?.dataset[recIdx.value] ?? {})
const lastTurn = computed(() => state.value?.feedback[state.value.feedback.length - 1] ?? null)
const waiting = computed(() => busy.value)

// 제출한 단계는 규칙 판정(FR-201)으로 정답·오답·제출함을 보인다. 차단(G4)은 1차대로
const verdictOf = (id: number): Verdict => d.value?.steps[id]?.verdict ?? 'none'
const rail = computed<RailItem[]>(() => allSteps.value.map((s) => {
  const p = d.value!.progress
  const v = verdictOf(s.step_id)
  const blocked = !!gate.value && sel.value === s.step_id
  const st: RailItem['state'] = blocked ? 'blocked' : p.path.includes(s.step_id) && v !== 'none' ? v : p.currentStepId === s.step_id ? 'current' : 'todo'
  return { key: s.step_id, label: `M${s.mission_no}-${s.step_no} ${STEP_TYPE[s.step_type]}`, state: st, note: st === 'blocked' ? 'G4' : undefined, current: sel.value === s.step_id }
}))
const stepVerdict = computed<Verdict>(() => (step.value ? verdictOf(step.value.step_id) : 'none'))
const isLastSubmitted = computed(() => !!d.value?.progress.complete && !!step.value && d.value.progress.path[d.value.progress.path.length - 1] === step.value.step_id)
const target = computed(() => d.value?.missions?.find((m) => m.missionNo === step.value?.mission_no) ?? null)
const recall = computed(() => (step.value ? d.value?.recall?.[step.value.step_id] ?? [] : []))
const incorrectSteps = computed(() => allSteps.value.filter((s) => verdictOf(s.step_id) === 'incorrect'))

function selectStep(id: number) {
  const p = d.value!.progress
  if (!p.path.includes(id) && p.currentStepId !== id) { msg.value = '아직 열리지 않은 단계입니다. 이전 단계를 먼저 제출하세요.'; return }
  msg.value = ''; sel.value = id; gate.value = null; err.value = ''
  const st = d.value!.steps[id]
  values.value = { ...(st?.inputs ?? {}) }
  choiceId.value = st?.choice_id ?? null
  // 입력 폼 단계는 미션 대상 레코드를 자동 선택한다 (FR-251·255)
  const s = allSteps.value.find((x) => x.step_id === id)
  const t = d.value!.missions?.find((m) => m.missionNo === s?.mission_no)?.targetRecordNo
  if (s?.step_type === 'form' && t != null) { const i = d.value!.dataset.findIndex((r) => Number(r.record_no) === t); if (i >= 0) recIdx.value = i }
  fieldErr.value = Object.fromEntries((st?.errors ?? []).map((e) => [e.field_key, e.error_code]))
}
async function load(keepSel = false) {
  d.value = await api<RunData>(`/runs/${runId}`)
  const p = d.value.progress
  const target = keepSel && sel.value ? sel.value : p.currentStepId ?? p.path[p.path.length - 1] ?? allSteps.value[0]?.step_id ?? null
  if (target) selectStep(target)
}
onMounted(() => load().catch((e) => { err.value = (e as Error).message }))

const submitReason = computed(() => {
  if (ended.value) return '종료된 실습입니다'
  if (!step.value) return '단계를 고르세요'
  if (!editable.value) return '이전 단계를 먼저 제출해야 합니다'
  if (step.value.step_type === 'branch' && !choiceId.value) return '처리 방법을 하나 고르세요'
  if (step.value.step_type === 'narrative' && !(values.value.answer ?? '').trim()) return '서술 답안을 입력하세요'
  if (busy.value) return '처리 중입니다'
  return null
})
async function submit() {
  if (!step.value) return
  busy.value = true; gate.value = null; err.value = ''; msg.value = ''
  try {
    const r = await post<{ feedback: Turn; progress: RunData['progress']; verdict: Verdict }>(`/runs/${runId}/attempts`, {
      stepId: step.value.step_id, values: values.value, choiceId: choiceId.value,
      recordNo: step.value.step_type === 'form' ? Number(record.value.record_no) || undefined : undefined,
      llmMode: (d.value?.canUseTestLlm && llmMode.value) || undefined
    })
    const at = step.value.step_id
    await load(true)
    const next = r.progress.currentStepId
    msg.value = r.verdict === 'incorrect' ? '제출했습니다. 오답입니다 — 디지털 사수의 설명을 보고 이 단계를 다시 풀어 보길 권합니다.'
      : next ? '제출했습니다. 디지털 사수의 피드백을 확인한 뒤 다음 단계로 이동하세요.' : '마지막 단계까지 제출했습니다. 최종 제출로 채점을 받으세요.'
    sel.value = at
  } catch (e) {
    const x = e as ApiError
    if (x.gate) {
      gate.value = x.gate
      const v = (x.gate.violations as { field_key: string; error_code: string }[] | undefined) ?? []
      fieldErr.value = Object.fromEntries(v.map((e2) => [e2.field_key, e2.error_code]))
    } else err.value = x.message
  } finally { busy.value = false }
}
function goNext() { const n = d.value?.progress.currentStepId; if (n) selectStep(n) }
async function ask(kind: 'question' | 'reanalysis') {
  if (!state.value) return
  busy.value = true; err.value = ''
  try {
    await post('/feedback/compose', { attemptId: state.value.last_attempt_id, kind, question: kind === 'question' ? question.value : undefined, llmMode: (d.value?.canUseTestLlm && llmMode.value) || undefined })
    question.value = ''; await load(true)
  } catch (e) { err.value = (e as Error).message } finally { busy.value = false }
}
async function finish() {
  busy.value = true; err.value = ''
  try { const r = await post<{ gradingIds: number[] }>(`/runs/${runId}/end`, { llmMode: (d.value?.canUseTestLlm && llmMode.value) || undefined }); router.push(r.gradingIds[0] ? `/gradings/${r.gradingIds[0]}` : '/gradings') }
  catch (e) { err.value = (e as Error).message; busy.value = false }
}
async function abort() {
  try { await post(`/runs/${runId}/abort`); router.push('/runs') } catch (e) { err.value = (e as Error).message }
}
async function reportError() {
  try { const r = await post<{ errorRefNo: string }>(`/runs/${runId}/sandbox-errors`); msg.value = `화면 오류를 기록했습니다. 기록 번호 ${r.errorRefNo} — 직전 제출 단계까지 저장되어 있습니다.`; await load(true) }
  catch (e) { err.value = (e as Error).message }
}
const OUTCOME: Record<string, { text: string; tone: string }> = {
  matched: { text: '조문 근거 확인', tone: 'done' }, mismatch: { text: '인용 불일치 G5', tone: 'block' }, timeout: { text: '응답 지연', tone: 'wait' },
  disabled: { text: 'AI 꺼짐', tone: 'draft' }, unapproved: { text: 'AI 공급원 미승인', tone: 'draft' }, pending: { text: '응답 대기', tone: 'wait' }
}
const ctx = computed(() => step.value ? `${d.value!.version.code} v${d.value!.run.version_no} · 미션 ${step.value.mission_no} 단계 ${step.value.step_no}` : '')
</script>

<template>
  <div v-if="d" class="page wide">
    <p class="crumb"><router-link to="/runs">내 실습</router-link> / {{ d.version.code }} {{ d.version.title }}</p>
    <div class="pagehead">
      <div>
        <h1>{{ d.version.title }} <span class="muted small mono">v{{ d.run.version_no }}</span></h1>
        <p class="lead" style="margin-bottom:var(--sp-3)">{{ JOB_LABEL[d.version.job_family] }} 직무 · {{ fmtDate(d.run.started_at) }} 시작 · 단계마다 제출하면 저장되어 언제든 이어서 할 수 있습니다.</p>
      </div>
      <div class="ds-btnbar">
        <span v-if="d.run.testMode" class="ds-badge wait">{{ TEST_MODE_LABEL }}</span>
        <StatusBadge :value="!d.run.ended_at ? 'in_progress' : d.run.end_kind === 'aborted' ? 'aborted' : 'finish'" />
        <button v-if="!ended" class="ds-btn sm quiet" @click="reportError">화면 오류 신고</button>
        <button v-if="!ended" class="ds-btn sm" @click="confirmAbort = true">실습 중단</button>
      </div>
    </div>
    <NoticeBlock v-if="d.run.newerVersionAvailable && !ended" tone="wait" label="새 판 있음"
      :title="`현재 게시 판은 v${d.run.current_version_no}입니다. 이 실습은 시작한 판 v${d.run.version_no}로 이어서 채점됩니다.`">새 판으로 하려면 내 실습에서 '새로 시작'을 고르세요(이 실습은 중단으로 기록됩니다).</NoticeBlock>
    <div v-if="confirmAbort" class="ds-inline-warn" role="alert">중단하면 이 실습은 <b>중단</b>으로 기록되고(삭제되지 않음) 이수·수료 판정에서 빠집니다.
      <span class="ds-btnbar" style="margin-top:6px"><button class="ds-btn sm primary" @click="abort">중단 기록</button><button class="ds-btn sm" @click="confirmAbort = false">취소</button></span></div>

    <ProgressRail :items="rail" label="진행 단계" @select="(k) => selectStep(Number(k))" />
    <p v-if="msg" role="status" class="okmsg">{{ msg }}</p>
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>

    <div v-if="ended" class="panel" style="margin:var(--sp-3) 0">
      <strong>종료된 실습입니다.</strong> 입력은 읽기 전용입니다.
      <span class="chips" style="margin-top:6px"><router-link v-for="g in d.gradings" :key="g.grading_id" :to="`/gradings/${g.grading_id}`" class="ds-btn sm">미션 {{ g.mission_no }} 결과 <StatusBadge :value="g.display_status" /></router-link></span>
    </div>

    <div v-if="step" class="s4">
      <!-- 왼쪽: 업무 상황과 클론 프레임 -->
      <section class="left" aria-label="실습 화면">
        <div class="panel situation">
          <div class="phead"><h3 style="margin:0">미션 {{ step.mission_no }} · 단계 {{ step.step_no }} <span class="ds-badge draft">{{ STEP_TYPE[step.step_type] }}</span></h3>
            <span class="muted small">{{ step.task_name }}<template v-if="step.rubric_max_score"> · 배점 {{ step.rubric_max_score }}점</template></span></div>
          <p style="margin:0 0 6px">{{ step.situation_text ?? '업무 상황 설명이 없습니다.' }}</p>
          <dl v-if="recall.length" class="recall" aria-label="이 단계에 필요한 정보"><span class="muted small">이 단계에 필요한 정보</span>
            <template v-for="r in recall" :key="r.label"><dt>{{ r.label }}</dt><dd>{{ r.value }}</dd></template></dl>
          <div class="chips"><span class="muted small">근거 조문</span><CiteChip v-for="c in step.clauses" :key="c.clause_code" :code="c.clause_code" @open="drawer = c" /></div>
        </div>

        <template v-if="step.step_type === 'form'">
          <div v-if="d.dataset.length > 1" class="toolbar small"><label for="rec">조회 레코드 (비식별 변환 값)</label>
            <select id="rec" v-model.number="recIdx"><option v-for="(r, i) in d.dataset" :key="i" :value="i">#{{ r.record_no }}{{ target?.targetRecordNo === Number(r.record_no) ? ' (문제의 대상)' : '' }}</option></select>
            <span v-if="target?.targetRecordNo" class="muted">문제의 대상: 레코드 #{{ target.targetRecordNo }}<template v-if="Number(record.record_no) !== target.targetRecordNo"> — 지금 다른 레코드를 보고 있습니다</template></span></div>
          <p v-if="target?.targetNotice" class="ds-inline-warn" role="note">{{ target.targetNotice }}</p>
          <CloneFrame :screen="screen" :values="values" :errors="fieldErr" :dataset="record" :readonly="!editable" :messages="d.errorMessages"
            @input="(k, v) => (values[k] = v)" @blur-field="(k, c) => { if (c) fieldErr[k] = c; else delete fieldErr[k] }" />
        </template>
        <fieldset v-else-if="step.step_type === 'branch'" class="panel choices" :disabled="!editable">
          <legend class="lbl">처리 방법을 고르세요</legend>
          <!-- 2차 (FR-301): 라디오의 접근 이름을 선택지 문구와 id/for 로 명시 연결 -->
          <div v-for="(c, ci) in step.choices" :key="c.choice_id" class="ds-radio choice" :class="{ on: choiceId === c.choice_id }">
            <input :id="'ch-' + c.choice_id" v-model="choiceId" type="radio" name="choice" :value="c.choice_id" :data-first="ci === 0 ? 'choice' : undefined" />
            <label :for="'ch-' + c.choice_id">{{ c.label }}</label>
          </div>
        </fieldset>
        <div v-else class="panel">
          <label for="ans" class="lbl">서술 답안 (2,000자 이내 · 전화번호 등 민감 정보는 입력하지 마세요)</label>
          <textarea id="ans" v-model="values.answer" class="ta" rows="8" maxlength="2000" :readonly="!editable"></textarea>
          <div class="muted small" style="text-align:right">{{ (values.answer ?? '').length }} / 2000</div>
        </div>

        <GateBlock v-if="gate" :gate="gate" />
        <p v-if="!ended && stepVerdict === 'incorrect'" class="retry" role="status"><span aria-hidden="true">!</span> 이 단계는 <b>오답</b>입니다. 디지털 사수의 설명을 보고 다시 제출해 보세요. 다음 단계로 넘어갈 수도 있습니다.</p>
        <div class="ds-btnbar" style="margin-top:var(--sp-3)">
          <ReasonButton :kind="stepVerdict === 'incorrect' || !state ? 'primary' : ''" :reason="submitReason" :reset-key="sel" :focus-target="step.step_type === 'branch' ? '[data-first=choice]' : step.step_type === 'narrative' ? '#ans' : undefined" @click="submit">{{ state ? '다시 제출' : '단계 제출' }}</ReasonButton>
          <button v-if="!ended && state && d.progress.currentStepId && d.progress.currentStepId !== step.step_id" class="ds-btn" :class="{ primary: stepVerdict !== 'incorrect', quiet: stepVerdict === 'incorrect' }" @click="goNext">다음 단계로 →</button>
          <span class="spacer"></span>
          <ReasonButton v-if="!ended" :reason="d.progress.complete ? (busy ? '처리 중입니다' : null) : '마지막 단계까지 모두 제출해야 합니다'" :kind="d.progress.complete ? 'primary' : ''" @click="finish">최종 제출·채점</ReasonButton>
        </div>
        <p v-if="!ended && d.progress.complete && incorrectSteps.length" class="muted small">오답 단계 {{ incorrectSteps.length }}개: {{ incorrectSteps.map((s) => `M${s.mission_no}-${s.step_no}`).join(', ') }} — 최종 제출 전에 다시 풀어 볼 수 있습니다.</p>
        <p v-if="state" class="muted small">이 단계 제출 {{ state.attempt_count }}회 · 모든 시도와 입력 오류는 기록으로 남습니다.</p>
      </section>

      <!-- 오른쪽: 디지털 사수 -->
      <aside class="right sticky" aria-label="디지털 사수 피드백" aria-live="polite">
        <div class="panel sasu">
          <div class="phead"><h3 style="margin:0"><span class="mark" aria-hidden="true">사</span> 디지털 사수</h3>
            <label v-if="d.canUseTestLlm" class="small muted">시험용 AI
              <select v-model="llmMode" aria-label="시험용 AI 응답 모드"><option value="">자동</option><option value="match">일치</option><option value="mismatch">불일치</option><option value="delay">지연</option><option value="fail">장애</option></select></label></div>
          <p v-if="!state" class="muted">단계를 제출하면 연결된 SOP 조문을 근거로 피드백을 드립니다.</p>
          <p v-else-if="!state.feedback.length" class="muted">이 단계의 피드백 기록이 없습니다. 입력 오류가 남아 있으면 분석하지 않습니다.</p>
          <article v-for="t in state?.feedback ?? []" :key="t.turn_id ?? t.turn_kind" class="turn">
            <div class="chips"><span class="ds-badge" :class="OUTCOME[t.outcome]?.tone ?? 'draft'">{{ OUTCOME[t.outcome]?.text ?? t.outcome }}</span>
              <span class="muted small">{{ t.turn_kind === 'question' ? '추가 질문' : t.turn_kind === 'reanalysis' ? '재분석' : '제출 분석' }}<template v-if="t.turn_no"> #{{ t.turn_no }}</template></span>
              <span v-if="t.test_llm_mode" class="ds-badge wait">{{ TEST_MODE_LABEL }} · {{ t.test_llm_mode }}</span></div>
            <p v-if="t.question_text" class="q">Q. {{ t.question_text }}</p>
            <!-- 제출 분석: 판정은 규칙(is_correct), 오답이면 세 줄. 질문·재분석: 판정 없이 답변만 (FR-231) -->
            <template v-if="t.turn_kind === 'submission' && !t.legacy">
              <p v-if="t.is_correct === true" class="ok"><b>정답입니다.</b> 연결 조문 기준에 맞게 처리했습니다.</p>
              <dl v-if="t.is_correct === false" class="lines">
                <div v-if="t.my_answer"><dt>내 답</dt><dd>{{ t.my_answer }}</dd></div>
                <div v-if="t.criterion"><dt>조문 기준</dt><dd>{{ t.criterion.text }} <span class="src">{{ SOURCE_LABEL[t.criterion.source] }}</span></dd></div>
                <div v-if="t.gap"><dt>차이</dt><dd>{{ t.gap.text }} <span class="src">{{ SOURCE_LABEL[t.gap.source] }}</span></dd></div>
              </dl>
              <p v-if="t.next_action_text" class="small"><b>다음 행동:</b> {{ t.next_action_text }}</p>
            </template>
            <template v-else-if="t.turn_kind !== 'submission' && !t.legacy && t.answer"><p class="answer">{{ t.answer }}</p></template>
            <template v-else-if="t.outcome === 'matched' && t.legacy">
              <p v-if="t.turn_kind === 'submission' && t.is_correct" class="ok"><b>정답입니다.</b></p>
              <p v-else-if="t.guide_text" class="guide">{{ t.guide_text }}</p>
              <p v-if="t.next_action_text" class="small"><b>다음 행동:</b> {{ t.next_action_text }}</p>
            </template>
            <GateBlock v-if="t.gate" :gate="t.gate" />
            <p v-if="t.outcome !== 'matched'" class="small muted">AI 응답 문장을 표시하지 않습니다{{ t.criterion || t.gap ? '(전문가 해설은 위에 표시)' : '' }}. 아래 조문 원문으로 확인하세요.</p>
            <div class="chips"><span class="muted small">근거</span><CiteChip v-for="c in t.clauses" :key="c.clause_code" :code="c.clause_code" @open="drawer = c" /></div>
          </article>
          <div v-if="state && !ended" class="ask">
            <label for="q" class="lbl">추가 질문</label>
            <textarea id="q" v-model="question" class="ta" rows="2" maxlength="1000" placeholder="이 처리의 근거가 궁금한 점을 물어보세요"></textarea>
            <div class="ds-btnbar">
              <ReasonButton size="sm" :reason="waiting ? '응답을 기다리는 중입니다' : question.trim().length < 2 ? '질문을 2자 이상 입력하세요' : null" :reset-key="sel" focus-target="#q" @click="ask('question')">질문하기</ReasonButton>
              <ReasonButton size="sm" kind="quiet" :reason="waiting ? '응답을 기다리는 중입니다' : null" @click="ask('reanalysis')">다시 분석</ReasonButton>
            </div>
          </div>
          <p v-if="lastTurn && lastTurn.ms" class="muted small">응답 {{ (lastTurn.ms / 1000).toFixed(1) }}초</p>
        </div>
      </aside>
    </div>
    <ClauseDrawer :clause="drawer" :context="ctx" @close="drawer = null" />
  </div>
  <div v-else class="page"><p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p><p v-else class="muted">실습을 불러오는 중…</p></div>
</template>

<style scoped>
.s4{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:var(--sp-4);margin-top:var(--sp-4);align-items:start}
.left{display:grid;gap:var(--sp-3)}
.situation p{font-size:14.5px}
.choices{border:1px solid var(--border);display:grid;gap:var(--sp-2);margin:0}
.choice{padding:10px 12px;border:1px solid var(--border);border-radius:var(--r-md);cursor:pointer}
.choice.on{border-color:var(--primary);background:var(--primary-soft)}
.sasu .mark{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:6px;background:var(--primary);color:var(--on-primary);font-size:12px;margin-right:4px}
.turn{border-top:1px solid var(--border);padding:var(--sp-3) 0;display:grid;gap:6px}
.turn p{margin:0;font-size:14px}
.turn .q{color:var(--text-2)}
.turn .ok{color:var(--ok-fg)}
.lines{margin:0;display:grid;gap:4px}
.lines div{display:grid;grid-template-columns:5.5em 1fr;gap:6px;font-size:14px}
.lines dt{font-weight:700;color:var(--text-2)}
.lines dd{margin:0}
.lines .src,.turn .src{font-size:11.5px;color:var(--text-3);border:1px solid var(--border);border-radius:var(--r-sm);padding:0 4px;margin-left:2px;white-space:nowrap}
.answer{white-space:pre-wrap}
.recall{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin:4px 0 8px;padding:6px 8px;background:var(--surface-2);border-radius:var(--r-sm)}
.recall dt{font-weight:700;font-size:13px}
.recall dd{margin:0 8px 0 0;font-size:13.5px}
.retry{margin:var(--sp-2) 0 0;padding:6px 10px;background:var(--wait-bg);border:1px solid var(--wait-border);border-radius:var(--r-md);color:var(--wait-fg);font-size:13.5px}
.retry span{font-weight:800;margin-right:4px}
.choice{display:flex;gap:8px;align-items:center}
.choice label{flex:1;cursor:pointer}
.ask{border-top:1px solid var(--border);padding-top:var(--sp-3);display:grid;gap:6px}
@media (max-width:900px){.s4{grid-template-columns:1fr}}
</style>
