<script setup lang="ts">
// S2 시나리오 저작 (US2, T068): 미션·단계·선택지·조문 연결·모범 답안·Rubric·예외 케이스를 편집한다.
// 게시 점검 패널(차단·경고·안내)에서 항목을 누르면 해당 단계로 이동한다. 되돌릴 수 없음을 확인한 뒤 게시한다.
// 저장 실패 시 입력은 화면에 남고(revision 충돌 포함), 저장하지 않은 변경이 있으면 이탈 전에 확인한다.
// 2차 (FR-227·253·267): 미션 대상 레코드, 단계 기준 요약·재표시 항목, 선택지·입력 칸 해설(연결 조문 번호 필수), 서술 평가 기준 항목.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { api, post, put, ApiError, type GateInfo } from '../api/client'
import { JOB_LABEL, STEP_TYPE, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import GateBlock from '../components/GateBlock.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import CiteChip from '../components/CiteChip.vue'
import ClauseDrawer, { type Clause } from '../components/ClauseDrawer.vue'

interface Choice { label: string; nextStepNo: number | null; isTerminal: boolean; explanationText: string }
interface Step { stepNo: number; candidateId: number; type: string; situationText: string; cloneScreenKey: string; modelAnswer: string; rubricCriteria: string; rubricMaxScore: number | null; clauseIds: number[]; choices: Choice[]
  criterionSummary: string; fieldExplanations: { fieldKey: string; explanationText: string }[]; recallFields: { datasetFieldName: string; label: string }[]; rubricItems: { label: string }[] }
interface Mission { missionNo: number; targetRecordNo: number | null; steps: Step[] }
interface Finding { level: string; code: string; message: string; missionNo?: number; stepNo?: number }
interface Findings { blocks: Finding[]; warnings: Finding[]; infos: Finding[]; canPublish: boolean }
interface SopClause { clause_id: number; clause_code: string; body: string; document: string }
interface Version {
  version_id: number; scenario_id: number; code: string; title: string; job_family: string; version_no: number; status: string; display_status: string; revision: number
  created_by: string; published_by: string | null; published_at: string | null; editable: boolean; current_version_no: number | null
  tasks: { candidate_id: number; task_name: string }[]
  missions: { mission_no: number; target_record_no: number | null; steps: { step_no: number; step_type: string; candidate_id: number; situation_text: string | null; clone_screen_key: string | null; model_answer?: string | null; rubric_criteria: string | null; rubric_max_score: number | null; clauses: SopClause[]; choices: { label: string; next_step_no: number | null; is_terminal: number; explanation_text?: string | null }[]
    criterion_summary?: string | null; field_explanations?: { field_key: string; explanation_text: string }[]; recall_fields?: { dataset_field_name: string; label: string }[]; rubric_items?: { label: string }[] }[] }[]
  exception_cases: { mission_no: number | null; step_no: number | null; description: string }[]
  clone_screens: { screen_key: string; program_name: string; title: string; fields: { field_key: string; label: string; field_type: string; rule: string | null; error_code: string | null; dataset_field_name: string | null }[] }[]
  history: { action: string; revision: number; edited_at: string; edited_by: string }[]; versions: { version_id: number; version_no: number; display_status: string }[]
}
const route = useRoute()
const router = useRouter()
const s = useSession()
const vid = Number(route.params.versionId)
const v = ref<Version | null>(null)
const missions = ref<Mission[]>([])
const tasks = ref<number[]>([])
const cases = ref<{ missionNo: number | null; stepNo: number | null; description: string }[]>([])
const candidates = ref<{ candidate_id: number; task_name: string }[]>([])
const clauses = ref<SopClause[]>([])
const findings = ref<Findings | null>(null)
const dirty = ref(false)
const gate = ref<GateInfo | null>(null)
const msg = ref(''); const err = ref('')
const conflict = ref(false)
const confirmPublish = ref(false)
const drawer = ref<Clause | null>(null)
const drawerCtx = ref('')
const clauseQuery = ref<Record<string, string>>({})
const screenEdit = ref<{ key: string; json: string } | null>(null)

const editable = computed(() => !!v.value?.editable)
const clauseMap = computed(() => new Map(clauses.value.map((c) => [c.clause_id, c])))

function fromVersion(x: Version) {
  tasks.value = x.tasks.map((t) => t.candidate_id)
  missions.value = x.missions.map((m) => ({ missionNo: m.mission_no, targetRecordNo: m.target_record_no ?? null, steps: m.steps.map((st) => ({
    stepNo: st.step_no, candidateId: st.candidate_id, type: st.step_type, situationText: st.situation_text ?? '', cloneScreenKey: st.clone_screen_key ?? '',
    modelAnswer: st.model_answer ?? '', rubricCriteria: st.rubric_criteria ?? '', rubricMaxScore: st.rubric_max_score, clauseIds: st.clauses.map((c) => c.clause_id),
    choices: st.choices.map((c) => ({ label: c.label, nextStepNo: c.next_step_no, isTerminal: !!c.is_terminal, explanationText: c.explanation_text ?? '' })),
    criterionSummary: st.criterion_summary ?? '',
    fieldExplanations: (st.field_explanations ?? []).map((f) => ({ fieldKey: f.field_key, explanationText: f.explanation_text })),
    recallFields: (st.recall_fields ?? []).map((f) => ({ datasetFieldName: f.dataset_field_name, label: f.label })),
    rubricItems: (st.rubric_items ?? []).map((r) => ({ label: r.label }))
  })) }))
  if (!missions.value.length) missions.value = [{ missionNo: 1, targetRecordNo: null, steps: [] }]
  cases.value = x.exception_cases.map((e) => ({ missionNo: e.mission_no, stepNo: e.step_no, description: e.description }))
}
async function load() {
  v.value = await api<Version>(`/scenario-versions/${vid}`)
  fromVersion(v.value)
  const [c, cl, f] = await Promise.all([api<typeof candidates.value>(`/task-candidates?job=${v.value.job_family}`), api<SopClause[]>(`/sop-clauses?job=${v.value.job_family}`), api<Findings>(`/scenario-versions/${vid}/findings`)])
  candidates.value = c; clauses.value = cl; findings.value = f
  dirty.value = false; conflict.value = false
}
onMounted(load)
const mark = () => { dirty.value = true }
const beforeUnload = (e: BeforeUnloadEvent) => { if (dirty.value) { e.preventDefault(); e.returnValue = '' } }
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
onBeforeRouteLeave(() => (dirty.value ? confirm('저장하지 않은 변경이 있습니다. 이 화면을 떠나면 변경 내용이 사라집니다. 떠날까요?') : true))

function addStep(m: Mission) { m.steps.push({ stepNo: m.steps.length + 1, candidateId: tasks.value[0] ?? candidates.value[0]?.candidate_id ?? 0, type: 'branch', situationText: '', cloneScreenKey: '', modelAnswer: '', rubricCriteria: '', rubricMaxScore: null, clauseIds: [], choices: [{ label: '', nextStepNo: null, isTerminal: true, explanationText: '' }], criterionSummary: '', fieldExplanations: [], recallFields: [], rubricItems: [] }); mark() }
// 해설·기준 요약은 이 단계에 연결된 조문 번호를 포함해야 저장된다 (서버·DB 가 한 번 더 확인)
const codesOf = (st: Step) => st.clauseIds.map((id) => clauseMap.value.get(id)?.clause_code).filter(Boolean) as string[]
const citeHint = (st: Step, t: string) => (!t.trim() || codesOf(st).some((c) => t.includes(c)) ? '' : `연결 조문 번호(${codesOf(st).join(', ') || '먼저 조문을 연결하세요'})를 적어야 저장됩니다`)
const screenFields = (st: Step) => (v.value?.clone_screens.find((c) => c.screen_key === st.cloneScreenKey)?.fields ?? []).filter((f) => f.field_type !== 'readonly')
const datasetFields = computed(() => [...new Set((v.value?.clone_screens ?? []).flatMap((c) => c.fields.map((f) => f.dataset_field_name).filter(Boolean)))] as string[])
function fieldExpl(st: Step, key: string) {
  let e = st.fieldExplanations.find((x) => x.fieldKey === key)
  if (!e) { e = { fieldKey: key, explanationText: '' }; st.fieldExplanations.push(e) }
  return e
}
function removeStep(m: Mission, i: number) { m.steps.splice(i, 1); m.steps.forEach((x, j) => (x.stepNo = j + 1)); mark() }
function addMission() { missions.value.push({ missionNo: missions.value.length + 1, targetRecordNo: null, steps: [] }); mark() }
function link(st: Step, id: number) { if (!st.clauseIds.includes(id)) st.clauseIds.push(id); mark() }
function unlink(st: Step, id: number) { st.clauseIds = st.clauseIds.filter((x) => x !== id); mark() }
const search = (key: string) => { const q = (clauseQuery.value[key] ?? '').trim(); return q ? clauses.value.filter((c) => c.clause_code.includes(q) || c.body.includes(q)).slice(0, 6) : [] }
function openClause(id: number, m: number, n: number) { const c = clauseMap.value.get(id); if (c) { drawer.value = c; drawerCtx.value = `${v.value!.code} v${v.value!.version_no} · 미션 ${m} 단계 ${n}` } }
async function goto(f: Finding) {
  if (!f.stepNo) return
  await nextTick()
  const el = document.getElementById(`step-${f.missionNo}-${f.stepNo}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus()
}
async function save() {
  msg.value = ''; err.value = ''; gate.value = null
  try {
    const body = missions.value.map((m) => ({ ...m, steps: m.steps.map((st) => ({ ...st, fieldExplanations: st.fieldExplanations.filter((f) => f.explanationText.trim()),
      recallFields: st.recallFields.filter((f) => f.datasetFieldName && f.label.trim()), rubricItems: st.type === 'narrative' ? st.rubricItems.filter((r) => r.label.trim()) : [] })) }))
    const r = await post<{ revision: number; findings: Findings }>(`/scenario-versions/${vid}/compose`, { revision: v.value!.revision, taskCandidateIds: tasks.value, missions: body, exceptionCases: cases.value })
    v.value!.revision = r.revision; findings.value = r.findings; dirty.value = false; msg.value = `저장했습니다 (저장 번호 ${r.revision}).`
  } catch (e) {
    const x = e as ApiError
    err.value = x.message // 입력은 화면에 그대로 남는다
    if (x.data.reason === 'revision') conflict.value = true
  }
}
async function publish() {
  msg.value = ''; err.value = ''; gate.value = null
  try { await post(`/scenario-versions/${vid}/approve`, { confirm: true }); msg.value = '게시했습니다. 이 판은 이제 바꿀 수 없으며 편성·실습 대상에 오릅니다.'; await load() }
  catch (e) { const x = e as ApiError; if (x.gate) { gate.value = x.gate; findings.value = (x.data.gate as { findings?: Findings })?.findings ?? findings.value } else { err.value = x.message; if (x.data.findings) findings.value = x.data.findings as Findings } }
}
async function newVersion() { const r = await post<{ versionId: number }>(`/scenarios/${v.value!.scenario_id}/versions`); router.push(`/authoring/${r.versionId}`) }
function editScreen(sc: Version['clone_screens'][number] | null) {
  const base = sc ?? { screen_key: 'NEW_SCREEN', program_name: '업무 프로그램 (시험용 클론)', title: '화면 제목', fields: [] }
  screenEdit.value = { key: base.screen_key, json: JSON.stringify({ programName: base.program_name, title: base.title, fields: base.fields.map((f) => ({ fieldKey: f.field_key, label: f.label, fieldType: f.field_type, rule: f.rule ? JSON.parse(f.rule) : undefined, errorCode: f.error_code ?? undefined, datasetFieldName: f.dataset_field_name ?? undefined })) }, null, 2) }
}
async function saveScreen() {
  err.value = ''
  try { await put(`/scenario-versions/${vid}/clone-screens/${screenEdit.value!.key}`, JSON.parse(screenEdit.value!.json)); screenEdit.value = null; const keep = { m: missions.value, d: dirty.value }; await load(); if (keep.d) { missions.value = keep.m; dirty.value = true } msg.value = '화면 정의를 저장했습니다.' }
  catch (e) { err.value = e instanceof SyntaxError ? 'JSON 형식이 올바르지 않습니다' : (e as Error).message }
}
const publishReason = computed(() => dirty.value ? '저장하지 않은 변경이 있습니다. 먼저 저장하세요' : findings.value?.blocks.length ? `게시 점검 차단 ${findings.value.blocks.length}건` : !confirmPublish.value ? '되돌릴 수 없음 확인란을 선택하세요' : null)
const stepFindings = (m: number, n: number) => [...(findings.value?.blocks ?? []), ...(findings.value?.warnings ?? [])].filter((f) => f.missionNo === m && f.stepNo === n)
</script>
<template>
  <div v-if="v" class="page wide">
    <p class="crumb"><router-link to="/scenarios">시나리오</router-link> / {{ v.code }}</p>
    <div class="pagehead">
      <div><h1>{{ v.code }} {{ v.title }} <span class="mono">v{{ v.version_no }}</span> <StatusBadge :value="v.display_status" /></h1>
        <p class="lead">{{ JOB_LABEL[v.job_family] }} 직무 · 작성 {{ v.created_by }}<template v-if="v.published_at"> · 게시 {{ v.published_by }} {{ fmtDate(v.published_at) }}</template>
          · 판: <template v-for="x in v.versions" :key="x.version_id"><router-link :to="`/authoring/${x.version_id}`" :class="{ cur: x.version_id === v.version_id }">v{{ x.version_no }}</router-link> </template></p></div>
      <div class="ds-btnbar">
        <template v-if="editable"><span v-if="dirty" class="ds-badge wait">저장 안 됨</span><button class="ds-btn primary" @click="save">초안 저장</button></template>
        <button v-else-if="s.can('scenario.author') && v.status === 'published' && v.current_version_no === v.version_no" class="ds-btn" @click="newVersion">새 판 만들기</button>
      </div>
    </div>
    <NoticeBlock v-if="v.status === 'published'" tone="done" label="읽기 전용" :title="v.display_status === 'superseded' ? `이전 판입니다. 현재 게시 판은 v${v.current_version_no} 입니다.` : '게시된 판은 바꿀 수 없습니다. 고치려면 새 판을 만드세요.'" />
    <NoticeBlock v-else-if="!editable" tone="wait" label="조회 전용" title="현재 역할로는 이 초안을 편집할 수 없습니다. 담당 직무 현업 전문가만 편집·게시합니다." />
    <GateBlock v-if="gate" :gate="gate" />
    <p v-if="msg" role="status" class="okmsg">{{ msg }}</p>
    <NoticeBlock v-if="err" :title="err" label="저장·게시 실패">
      <template v-if="conflict">입력한 내용은 화면에 그대로 남아 있습니다. <button class="ds-btn sm" @click="load">최신 내용 불러오기 (내 변경 버림)</button></template>
    </NoticeBlock>

    <div class="authoring">
      <div class="editor">
        <section class="panel">
          <h3>업무 선택 <span class="muted small">(3~5건 권장)</span></h3>
          <div class="chips"><label v-for="c in candidates" :key="c.candidate_id" class="ds-check"><input v-model="tasks" type="checkbox" :value="c.candidate_id" :disabled="!editable" @change="mark" /> {{ c.task_name }}</label></div>
        </section>
        <section v-for="m in missions" :key="m.missionNo" class="panel mission">
          <h3>미션 {{ m.missionNo }} <span class="muted small">단계 {{ m.steps.length }}개</span></h3>
          <div class="ds-field target"><label :for="`tgt-${m.missionNo}`">대상 레코드 번호 <span class="muted small">(입력 폼 단계에서 자동 선택 · 비우면 NO_TARGET 경고)</span></label>
            <input :id="`tgt-${m.missionNo}`" v-model.number="m.targetRecordNo" type="number" min="1" class="ds-input" style="max-width:120px" :readonly="!editable" @input="mark" /></div>
          <article v-for="(st, i) in m.steps" :id="`step-${m.missionNo}-${st.stepNo}`" :key="i" class="stepcard" tabindex="-1" :class="{ hasblock: stepFindings(m.missionNo, st.stepNo).some((f) => f.level === 'block') }">
            <div class="sh"><span class="step">{{ st.stepNo }}</span>
              <select v-model="st.type" :disabled="!editable" aria-label="단계 유형" @change="mark"><option v-for="(l, k) in STEP_TYPE" :key="k" :value="k">{{ l }}</option></select>
              <select v-model.number="st.candidateId" :disabled="!editable" aria-label="업무" @change="mark"><option v-for="c in candidates" :key="c.candidate_id" :value="c.candidate_id">{{ c.task_name }}</option></select>
              <span class="spacer"></span>
              <button v-if="editable" class="ds-btn sm quiet" @click="removeStep(m, i)">단계 삭제</button>
            </div>
            <ul v-if="stepFindings(m.missionNo, st.stepNo).length" class="sf"><li v-for="(f, k) in stepFindings(m.missionNo, st.stepNo)" :key="k"><span class="ds-badge" :class="f.level === 'block' ? 'block' : 'wait'">{{ f.code }}</span> {{ f.message }}</li></ul>
            <div class="ds-field"><label>상황 설명 <span class="muted small">(이 단계에 필요한 정보 — 인물, 입사일 등 — 를 다시 적어 주세요)</span></label><textarea v-model="st.situationText" class="ds-input ta" :readonly="!editable" rows="2" @input="mark"></textarea></div>
            <div class="ds-field"><span class="lbl">근거 SOP 조문 (연결 필수 · G2)</span>
              <div class="chips"><span v-for="cid in st.clauseIds" :key="cid" class="chipwrap"><CiteChip :code="clauseMap.get(cid)?.clause_code ?? String(cid)" @open="openClause(cid, m.missionNo, st.stepNo)" /><button v-if="editable" class="x" :aria-label="`${clauseMap.get(cid)?.clause_code} 연결 해제`" @click="unlink(st, cid)">×</button></span>
                <span v-if="!st.clauseIds.length" class="ds-cite unlinked">연결된 조문 없음</span></div>
              <div v-if="editable" class="clsearch"><input v-model="clauseQuery[`${m.missionNo}-${i}`]" class="ds-input" placeholder="조문 번호·내용 검색" :aria-label="`단계 ${st.stepNo} 조문 검색`" />
                <ul><li v-for="c in search(`${m.missionNo}-${i}`)" :key="c.clause_id"><button class="ds-btn sm" @click="link(st, c.clause_id)">연결</button> <b class="mono">{{ c.clause_code }}</b> {{ c.body.slice(0, 60) }}…</li></ul></div>
            </div>
            <div v-if="st.type === 'branch'" class="ds-field"><span class="lbl">선택지</span>
              <div v-for="(ch, k) in st.choices" :key="k" class="toolbar">
                <input v-model="ch.label" class="ds-input" style="max-width:260px" :readonly="!editable" :aria-label="`선택지 ${k + 1}`" @input="mark" />
                <label class="ds-check"><input v-model="ch.isTerminal" type="checkbox" :disabled="!editable" @change="ch.isTerminal && (ch.nextStepNo = null); mark()" /> 마지막 단계</label>
                <select v-if="!ch.isTerminal" v-model.number="ch.nextStepNo" :disabled="!editable" aria-label="다음 단계" @change="mark"><option :value="null">다음 단계 선택</option><option v-for="x in m.steps.filter((y) => y.stepNo !== st.stepNo)" :key="x.stepNo" :value="x.stepNo">단계 {{ x.stepNo }}</option></select>
                <button v-if="editable" class="ds-btn sm quiet" @click="st.choices.splice(k, 1); mark()">삭제</button>
                <input v-model="ch.explanationText" class="ds-input expl" :readonly="!editable" :aria-label="`선택지 ${k + 1} 오답 해설`" placeholder="이 선택지를 골랐을 때의 오답 해설 (예: 입사일이 월 중간이라 PAY-3.1에 따라 …)" @input="mark" />
                <span v-if="citeHint(st, ch.explanationText)" class="hintw">{{ citeHint(st, ch.explanationText) }}</span>
              </div>
              <button v-if="editable" class="ds-btn sm" @click="st.choices.push({ label: '', nextStepNo: null, isTerminal: false, explanationText: '' }); mark()">선택지 추가</button>
            </div>
            <div v-if="st.type === 'form'" class="ds-field"><label>클론 화면</label>
              <select v-model="st.cloneScreenKey" class="ds-select" :disabled="!editable" @change="mark"><option value="">선택</option><option v-for="sc in v.clone_screens" :key="sc.screen_key" :value="sc.screen_key">{{ sc.screen_key }} · {{ sc.title }}</option></select></div>
            <div v-if="st.type === 'form' && screenFields(st).length" class="ds-field"><span class="lbl">입력 칸별 오답 해설 <span class="muted small">(연결 조문 번호 포함)</span></span>
              <div v-for="f in screenFields(st)" :key="f.field_key" class="toolbar"><span class="fl">{{ f.label }}</span>
                <input v-model="fieldExpl(st, f.field_key).explanationText" class="ds-input expl" :readonly="!editable" :aria-label="`${f.label} 오답 해설`" @input="mark" />
                <span v-if="citeHint(st, fieldExpl(st, f.field_key).explanationText)" class="hintw">{{ citeHint(st, fieldExpl(st, f.field_key).explanationText) }}</span></div></div>
            <div v-if="st.type !== 'narrative'" class="ds-field"><label>조문 기준 요약 <span class="muted small">(오답 피드백의 '조문 기준' 줄 · 연결 조문 번호 포함 · 비우면 AI 문장)</span></label>
              <textarea v-model="st.criterionSummary" class="ds-input ta" :readonly="!editable" rows="2" @input="mark"></textarea>
              <span v-if="citeHint(st, st.criterionSummary)" class="hintw">{{ citeHint(st, st.criterionSummary) }}</span></div>
            <div class="ds-field"><span class="lbl">이 단계에 다시 보일 정보 <span class="muted small">(대상 레코드의 변환 값)</span></span>
              <div v-for="(rf, k) in st.recallFields" :key="k" class="toolbar">
                <select v-model="rf.datasetFieldName" :disabled="!editable" aria-label="데이터셋 필드" @change="mark"><option value="">필드 선택</option><option v-for="df in datasetFields" :key="df" :value="df">{{ df }}</option></select>
                <input v-model="rf.label" class="ds-input" style="max-width:160px" :readonly="!editable" aria-label="표시 이름" placeholder="표시 이름" @input="mark" />
                <button v-if="editable" class="ds-btn sm quiet" @click="st.recallFields.splice(k, 1); mark()">삭제</button></div>
              <button v-if="editable" class="ds-btn sm" @click="st.recallFields.push({ datasetFieldName: '', label: '' }); mark()">정보 추가</button></div>
            <div v-if="st.type === 'narrative'" class="ds-field"><span class="lbl">평가 기준 항목 <span class="muted small">(서술 감점 사유에 빠진 항목으로 표시)</span></span>
              <div v-for="(ri, k) in st.rubricItems" :key="k" class="toolbar"><span class="muted small">{{ k + 1 }}</span>
                <input v-model="ri.label" class="ds-input expl" maxlength="300" :readonly="!editable" :aria-label="`평가 기준 항목 ${k + 1}`" @input="mark" />
                <button v-if="editable && k > 0" class="ds-btn sm quiet" aria-label="위로" @click="st.rubricItems.splice(k - 1, 0, st.rubricItems.splice(k, 1)[0]!); mark()">↑</button>
                <button v-if="editable" class="ds-btn sm quiet" @click="st.rubricItems.splice(k, 1); mark()">삭제</button></div>
              <button v-if="editable" class="ds-btn sm" @click="st.rubricItems.push({ label: '' }); mark()">항목 추가</button></div>
            <div class="grid2">
              <div v-if="s.me?.activeRole === 'expert'" class="ds-field"><label>모범 답안 <span class="muted small">{{ st.type === 'form' ? '(필드별 JSON, 예: {"work_days":"21"})' : st.type === 'branch' ? '(정답 선택지 문구)' : '(핵심 서술)' }}</span></label>
                <textarea v-model="st.modelAnswer" class="ds-input ta mono" :readonly="!editable" rows="2" @input="mark"></textarea></div>
              <div class="ds-field"><label>Rubric 기준 <span class="muted small">(없으면 미채점 G6 경고)</span></label><textarea v-model="st.rubricCriteria" class="ds-input ta" :readonly="!editable" rows="2" @input="mark"></textarea></div>
              <div class="ds-field" style="max-width:140px"><label>배점</label><input v-model.number="st.rubricMaxScore" type="number" min="1" class="ds-input" :readonly="!editable" @input="mark" /></div>
            </div>
          </article>
          <button v-if="editable" class="ds-btn sm" @click="addStep(m)">단계 추가</button>
        </section>
        <button v-if="editable" class="ds-btn" @click="addMission">미션 추가</button>
        <section class="panel">
          <h3>예외 케이스</h3>
          <div v-for="(c, i) in cases" :key="i" class="toolbar"><span class="muted small">단계</span><input v-model.number="c.stepNo" type="number" min="1" style="width:70px" :readonly="!editable" aria-label="단계 번호" @input="mark" /><input v-model="c.description" class="ds-input" :readonly="!editable" aria-label="예외 케이스 설명" @input="mark" /><button v-if="editable" class="ds-btn sm quiet" @click="cases.splice(i, 1); mark()">삭제</button></div>
          <button v-if="editable" class="ds-btn sm" @click="cases.push({ missionNo: 1, stepNo: null, description: '' }); mark()">예외 케이스 추가</button>
          <p v-if="!cases.length && !editable" class="muted">없음</p>
        </section>
        <section class="panel">
          <h3>클론 화면 정의 <span class="muted small">(판에 귀속 · 게시 후 변경 불가)</span></h3>
          <table class="ds-table"><thead><tr><th>화면</th><th>프로그램</th><th>필드</th><th></th></tr></thead>
            <tbody><tr v-for="sc in v.clone_screens" :key="sc.screen_key"><td class="mono">{{ sc.screen_key }}</td><td>{{ sc.program_name }} · {{ sc.title }}</td><td class="small">{{ sc.fields.map((f) => f.label).join(', ') }}</td>
              <td><button v-if="editable" class="ds-btn sm" @click="editScreen(sc)">편집</button></td></tr></tbody></table>
          <button v-if="editable" class="ds-btn sm" style="margin-top:8px" @click="editScreen(null)">화면 추가</button>
          <div v-if="screenEdit" class="ds-field" style="margin-top:8px"><label>화면 키 <input v-model="screenEdit.key" class="ds-input mono" style="max-width:220px" /></label>
            <textarea v-model="screenEdit.json" class="ds-input ta mono" rows="12" aria-label="화면 정의 JSON"></textarea>
            <div class="ds-btnbar"><button class="ds-btn primary sm" @click="saveScreen">화면 정의 저장</button><button class="ds-btn sm" @click="screenEdit = null">취소</button></div></div>
        </section>
      </div>
      <aside class="checkpanel">
        <section class="panel sticky">
          <h3>게시 점검</h3>
          <template v-if="findings">
            <p class="small"><StatusBadge :value="1" :text="`차단 ${findings.blocks.length}`" :tone="findings.blocks.length ? 'block' : 'done'" /> <StatusBadge :value="1" :text="`경고 ${findings.warnings.length}`" :tone="findings.warnings.length ? 'wait' : 'done'" /> <StatusBadge :value="1" :text="`안내 ${findings.infos.length}`" tone="draft" /></p>
            <p v-if="dirty" class="ds-inline-warn">저장하지 않은 변경은 점검에 반영되지 않았습니다.</p>
            <ul class="findings">
              <li v-for="(f, i) in [...findings.blocks, ...findings.warnings, ...findings.infos]" :key="i" :class="f.level">
                <button class="link" :disabled="!f.stepNo" @click="goto(f)"><span class="ds-badge" :class="f.level === 'block' ? 'block' : f.level === 'warn' ? 'wait' : 'draft'">{{ f.level === 'block' ? '차단' : f.level === 'warn' ? '경고' : '안내' }} {{ f.code }}</span> {{ f.message }}</button>
              </li>
              <li v-if="!findings.blocks.length && !findings.warnings.length && !findings.infos.length" class="muted">점검 항목이 없습니다</li>
            </ul>
            <template v-if="editable">
              <label class="ds-check"><input v-model="confirmPublish" type="checkbox" /> 게시하면 이 판을 되돌리거나 고칠 수 없음을 확인했습니다</label>
              <div class="ds-btnbar" style="margin-top:8px"><ReasonButton kind="primary" :reason="publishReason" @click="publish">게시</ReasonButton></div>
            </template>
          </template>
          <h3 style="margin-top:16px">저장 이력</h3>
          <ul class="hist"><li v-for="(h, i) in v.history" :key="i"><span class="ds-badge draft">{{ h.action === 'create' ? '생성' : h.action === 'save' ? '저장' : '게시' }}</span> {{ h.edited_by }} · {{ fmtDate(h.edited_at) }}</li></ul>
        </section>
      </aside>
    </div>
    <ClauseDrawer :clause="drawer" :context="drawerCtx" @close="drawer = null" />
  </div>
</template>
<style scoped>
.authoring{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:var(--sp-4);margin-top:var(--sp-4);align-items:start}
.editor{display:grid;gap:var(--sp-4)}
.stepcard{border:1px solid var(--border);border-radius:var(--r-md);padding:var(--sp-3);margin-bottom:var(--sp-3);display:grid;gap:var(--sp-2);background:var(--surface)}
.stepcard.hasblock{border-color:var(--block-border);border-left:4px solid var(--block-strong)}
.stepcard:focus{outline:2px solid var(--focus)}
.sh{display:flex;gap:var(--sp-2);align-items:center}
.sh select{font:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--border-strong);border-radius:var(--r-md);background:var(--surface);color:var(--text)}
.spacer{flex:1}
.step{width:24px;height:24px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:grid;place-items:center;font-size:12px;font-weight:700}
.ta{min-height:auto;padding:6px 10px;resize:vertical}
.grid2{display:grid;grid-template-columns:1fr 1fr 140px;gap:var(--sp-2)}
.sf{list-style:none;margin:0;padding:0;font-size:13px;display:grid;gap:2px}
.chipwrap{display:inline-flex;align-items:center}
.x{border:0;background:none;color:var(--text-3);cursor:pointer;font-size:16px;padding:0 4px}
.clsearch ul{list-style:none;margin:4px 0 0;padding:0;font-size:13px;display:grid;gap:4px}
.sticky{position:sticky;top:76px;max-height:calc(100vh - 100px);overflow:auto}
.findings{list-style:none;margin:8px 0;padding:0;display:grid;gap:6px;font-size:13px}
.findings .link{background:none;border:0;text-align:left;padding:0;font:inherit;color:var(--text);cursor:pointer}
.findings .link:disabled{cursor:default}
.hist{list-style:none;margin:0;padding:0;font-size:12.5px;display:grid;gap:4px;color:var(--text-2)}
.cur{font-weight:700;text-decoration:none}
.expl{flex:1;min-width:240px}
.hintw{font-size:12px;color:var(--wait-fg)}
.fl{min-width:90px;font-size:13px}
.target{margin-bottom:var(--sp-2)}
@media (max-width:1000px){.authoring{grid-template-columns:1fr}.grid2{grid-template-columns:1fr}}
</style>
