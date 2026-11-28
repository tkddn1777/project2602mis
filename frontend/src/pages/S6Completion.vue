<script setup lang="ts">
// S6 성과·수료 (US6, T117): 표만 보이고(차트 없음), 버튼에 대상 인원을 표시한다. 미충족 항목과 G8·G9, 추가 실습 요청·재판정·재시도.
// 강제 승인 수단은 없다. '수료 처리 완료'는 재시도 대상·발급 대기자가 없고 발급 완료가 1명 이상일 때만 활성이다.
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, post, ApiError, type GateInfo } from '../api/client'
import { fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import GateBlock from '../components/GateBlock.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
interface Row {
  assignment_id: number; trainee: string; session_name: string; done_scenarios: number; total_scenarios: number; cnt_normal: number; cnt_ungraded: number; cnt_withheld: number; cnt_appeal: number; cnt_grading: number
  judgment_status: string; issue_status: string; judged_at: string | null; judgment_count: number; g8_event_id: number | null; extra_requested: number; issue_attempts: number; certificate_ref: string | null
  scenarios: { code: string; title: string; display_status: string; rate_pct: number | null }[]; preview_unmet: string[]; unmet: { item_text: string }[]; needs_rejudge: boolean
}
const route = useRoute()
const s = useSession()
const id = Number(route.params.id)
const data = ref<{ curriculum: { name: string }; criteria: { objective_rate_pct: number; source_note: string; decided_at: string }; rows: Row[] } | null>(null)
const sel = ref<number[]>([])
const msg = ref(''); const err = ref('')
const gates = ref<GateInfo[]>([])
const testMode = ref('success')
const finished = ref(false)
const load = async () => { data.value = await api(`/curricula/${id}/completion`) }
onMounted(load)
const rows = computed(() => data.value?.rows ?? [])
const pick = (f: (r: Row) => boolean) => rows.value.filter(f).map((r) => r.assignment_id)
const toJudge = computed(() => sel.value.length ? sel.value : pick((r) => r.judgment_status === 'not_judged' || r.needs_rejudge))
const toIssue = computed(() => (sel.value.length ? rows.value.filter((r) => sel.value.includes(r.assignment_id)) : rows.value).filter((r) => r.issue_status === 'met_not_issued' || r.issue_status === 'failed_g9').map((r) => r.assignment_id))
async function act(fn: () => Promise<unknown>) { msg.value = ''; err.value = ''; gates.value = []; try { await fn(); await load() } catch (e) { const x = e as ApiError; if (x.gate) gates.value = [x.gate]; else err.value = x.message } }
const judge = () => act(async () => { const r = await post<{ result: string }[]>('/judgments', { assignmentIds: toJudge.value }); msg.value = `${r.length}명 판정: 충족 ${r.filter((x) => x.result === 'met').length}명, 미충족 ${r.filter((x) => x.result === 'unmet').length}명. 판정은 매번 새 이력으로 남습니다.`; sel.value = [] })
const issue = () => act(async () => {
  const r = await post<{ status: string; gate?: GateInfo }[]>('/certificates/dispatch', { assignmentIds: toIssue.value, testMode: testMode.value })
  msg.value = `발급 시도 ${r.length}명: 완료 ${r.filter((x) => x.status === 'issued').length}, 실패 ${r.filter((x) => x.status === 'failed').length}, 차단 ${r.filter((x) => x.status === 'blocked').length}, 이미 발급 ${r.filter((x) => x.status === 'already_issued').length}`
  gates.value = r.filter((x) => x.gate).map((x) => x.gate!).slice(0, 1); sel.value = []
})
const extra = (r: Row) => act(async () => { await post(`/evidence/${r.g8_event_id}/requests`); msg.value = `${r.trainee}에게 추가 실습을 요청했습니다. 신입사원의 작업 목록 맨 위에 올라갑니다.` })
const finishReason = computed(() => {
  if (rows.value.some((r) => r.issue_status === 'failed_g9')) return '발급 재시도 대상이 있습니다'
  if (rows.value.some((r) => r.issue_status === 'met_not_issued')) return '발급 대기자가 있습니다'
  if (!rows.value.some((r) => r.issue_status === 'issued')) return '발급 완료자가 없습니다'
  return null
})
const STATUS_TEXT: Record<string, string> = { normal: '정상', ungraded_g6: '미채점', narrative_withheld_g7: '보류', appeal_pending: '이의', grading: '채점 중', not_done: '미이수' }
</script>
<template>
  <div v-if="data" class="page wide">
    <p class="crumb"><router-link to="/curricula">과정 편성</router-link> / <router-link :to="`/curricula/${id}`">{{ data.curriculum.name }}</router-link> / 성과·수료</p>
    <div class="pagehead"><div><h1>성과·수료 처리</h1>
      <p class="lead">{{ data.curriculum.name }} · 수료 기준: 전 시나리오 이수 + 대기 건(미채점·보류·이의) 0건 + 시나리오별 객관 항목 득점률 {{ data.criteria.objective_rate_pct }}% 이상
        <span class="muted small">(출처: {{ data.criteria.source_note }})</span></p></div></div>
    <GateBlock v-for="(g, i) in gates" :key="i" :gate="g" />
    <p v-if="msg" role="status" class="okmsg">{{ msg }}</p>
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    <div class="panel toolbar">
      <ReasonButton kind="primary" :reason="toJudge.length ? null : '판정 대상이 없습니다'" @click="judge">수료 판정 ({{ toJudge.length }}명)</ReasonButton>
      <ReasonButton :reason="toIssue.length ? null : '발급 대상(충족·미발급, 재시도)이 없습니다'" @click="issue">수료증 발급 ({{ toIssue.length }}명)</ReasonButton>
      <label v-if="s.testAuth" class="small">발급 시스템(시험용) <select v-model="testMode"><option value="success">성공</option><option value="failure">실패</option><option value="noresponse">무응답</option></select></label>
      <span class="spacer"></span>
      <ReasonButton :reason="finished ? '처리 완료됨' : finishReason" @click="finished = true">수료 처리 완료</ReasonButton>
    </div>
    <NoticeBlock v-if="finished" tone="done" label="완료" title="이 과정의 수료 처리를 완료로 표시했습니다." />
    <p class="muted small">선택하지 않으면 버튼은 표시된 인원 전체(판정: 미판정·재판정 대상, 발급: 발급 대기·재시도 대상)에 적용됩니다.</p>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th><span class="sr">선택</span></th><th>신입사원</th><th>이수</th><th>시나리오별 상태·객관 득점률</th><th>대기 건</th><th>수료 판정</th><th>미충족 항목</th><th>발급</th><th>조치</th></tr></thead>
      <tbody><tr v-for="r in rows" :key="r.assignment_id">
        <td><input v-model="sel" type="checkbox" :value="r.assignment_id" :aria-label="`${r.trainee} 선택`" /></td>
        <td>{{ r.trainee }}<div class="muted small">{{ r.session_name }}</div></td>
        <td>{{ r.done_scenarios }}/{{ r.total_scenarios }}</td>
        <td class="small"><div v-for="x in r.scenarios" :key="x.code"><span class="mono">{{ x.code }}</span> {{ STATUS_TEXT[x.display_status] ?? x.display_status }}{{ x.rate_pct != null ? ` · ${x.rate_pct}%` : '' }}
          <span v-if="x.rate_pct != null && x.rate_pct < data.criteria.objective_rate_pct" class="ds-badge block">기준 미달</span></div></td>
        <td class="small">미채점 {{ r.cnt_ungraded }} · 보류 {{ r.cnt_withheld }} · 이의 {{ r.cnt_appeal }}</td>
        <td><StatusBadge :value="r.judgment_status === 'unmet' ? 'unmet' : r.judgment_status" />
          <div v-if="r.judged_at" class="muted small">{{ fmtDate(r.judged_at) }} · {{ r.judgment_count }}회</div>
          <div v-if="r.needs_rejudge" class="ds-badge wait">재판정 대상 (판정 후 점수 변경)</div></td>
        <td class="small"><ul v-if="r.unmet.length" class="plain"><li v-for="(u, i) in r.unmet" :key="i">{{ u.item_text }}</li></ul><span v-else class="muted">-</span></td>
        <td><StatusBadge :value="r.issue_status" /><div v-if="r.certificate_ref" class="mono small">{{ r.certificate_ref }}</div><div v-if="r.issue_attempts" class="muted small">시도 {{ r.issue_attempts }}회</div></td>
        <td><template v-if="r.g8_event_id"><button v-if="!r.extra_requested" class="ds-btn sm" @click="extra(r)">추가 실습 요청</button><span v-else class="muted small">추가 실습 요청함</span></template></td>
      </tr></tbody>
    </table></div>
  </div>
</template>
<style scoped>.plain{margin:0;padding-left:16px}.spacer{flex:1}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}</style>
