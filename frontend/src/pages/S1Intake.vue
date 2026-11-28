<script setup lang="ts">
// S1 비식별 탑재 (US3, T056): 원본 값 열 없음, 처리 방식은 마스킹·합성 둘뿐, G0·G1 차단 블록, 재검토 요청, 영향 확인 후 승인
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, patch, post, ApiError, type GateInfo } from '../api/client'
import { INTAKE_MODE, SOURCE_KIND, TREATMENT, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import GateBlock from '../components/GateBlock.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
import ProgressRail, { type RailItem } from '../components/ProgressRail.vue'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import MaskedValue from '../components/MaskedValue.vue'

interface Detail {
  batch_id: number; batch_code: string; intake_mode: string; intake_status: string; importEnabled: boolean
  sources: { source_kind: string }[]; fields: { field_id: number; field_name: string; sensitivity_kind: string; sensitivity_label: string; treatment: string }[]
  runs: { run_id: number; run_no: number; executed_at: string; executed_by: string; records: number; residual: string | null }[]
  reviews: { review_id: number; result: string; doc_no: string; reviewed_at: string; recorded_by: string }[]
  dataset: { dataset_id: number; loaded_at: string } | null; blocks: (GateInfo & { requested: boolean })[]
}
const route = useRoute()
const s = useSession()
const d = ref<Detail | null>(null)
const preview = ref<{ records: Record<string, string>[]; treatments: Record<string, string> } | null>(null)
const gate = ref<GateInfo | null>(null)
const msg = ref(''); const err = ref('')
const recordCount = ref(20)
const review = ref({ result: 'pass', docNo: '' })
const confirmLoad = ref(false)
const id = Number(route.params.batchId)
const op = computed(() => s.can('intake.operate'))
const loaded = computed(() => d.value?.intake_status === 'loaded')
const lastRun = computed(() => d.value?.runs[0] ?? null)

async function load() {
  d.value = await api<Detail>(`/intake-batches/${id}`)
  preview.value = lastRun.value ? await api(`/transform-runs/${lastRun.value.run_id}`) : null
}
onMounted(load)
const rail = computed<RailItem[]>(() => {
  const st = d.value?.intake_status
  const has = (x: string) => !!d.value && x
  return [
    { key: 'f', label: d.value?.intake_mode === 'synthetic_all' ? '합성 항목 정의' : '처리 방식 선택', state: 'done' },
    { key: 't', label: '변환', state: lastRun.value ? 'done' : 'current' },
    { key: 'g0', label: '잔존 점검', state: st === 'blocked_g0' ? 'blocked' : lastRun.value?.residual ? 'done' : lastRun.value ? 'current' : 'todo', note: st === 'blocked_g0' ? 'G0' : undefined },
    { key: 'g1', label: '보안성 검토', state: st === 'held_g1' ? 'blocked' : d.value?.reviews[0]?.result === 'pass' ? 'done' : st === 'awaiting_approval' ? 'current' : 'todo', note: st === 'held_g1' ? 'G1' : undefined },
    { key: 'h1', label: '탑재 승인', state: loaded.value ? 'done' : has('x') && st === 'awaiting_approval' && d.value?.reviews[0]?.result === 'pass' ? 'current' : 'todo' }
  ]
})
async function act(fn: () => Promise<unknown>, ok: string) {
  msg.value = ''; err.value = ''; gate.value = null
  try { await fn(); msg.value = ok; await load() } catch (e) { const x = e as ApiError; if (x.gate) gate.value = x.gate; else err.value = x.message }
}
const setTreatment = (fieldId: number, t: string) => act(() => patch(`/intake-batches/${id}/fields`, { fields: [{ fieldId, treatment: t }] }), '처리 방식을 바꿨습니다. 다시 변환하세요.')
const setByKind = (kind: string, t: string) => act(() => patch(`/intake-batches/${id}/fields`, { bySensitivity: { [kind]: t } }), `‘${kind}’ 구분 항목을 일괄 변경했습니다.`)
const transform = () => act(() => post(`/intake-batches/${id}/transform-runs`, { recordCount: recordCount.value }), '변환을 실행했습니다. 잔존 점검을 실행하세요.')
const validate = () => act(async () => { const r = await post<{ result: string }>(`/transform-runs/${lastRun.value!.run_id}/validate`); if (r.result === 'residual') throw new Error('잔존 민감정보가 검출되었습니다(G0). 처리 방식을 바꿔 다시 변환하세요.') }, '잔존 점검을 통과했습니다.')
const sendReview = () => act(() => post(`/intake-batches/${id}/infosec-reviews`, review.value), '보안성 검토 결과를 기록했습니다.')
const requestRereview = (eventId: number) => act(() => post(`/evidence/${eventId}/requests`), '보안 담당자에게 재검토를 요청했습니다. 보안 담당자의 작업 목록 맨 위에 올라갑니다.')
const approve = () => act(() => post(`/intake-batches/${id}/approve`), '탑재를 승인했습니다. 이제 실습에 이 데이터셋의 변환 값만 쓰입니다.')
const kinds = computed(() => [...new Set(d.value?.fields.map((f) => f.sensitivity_kind) ?? [])])
const approveReason = computed(() => loaded.value ? '이미 탑재됨' : !lastRun.value ? '변환을 먼저 실행하세요' : !lastRun.value.residual ? '잔존 점검을 먼저 실행하세요' : !confirmLoad.value ? '영향 확인란을 선택하세요' : null)
</script>
<template>
  <div v-if="d" class="page">
    <p class="crumb"><router-link to="/intake">비식별 탑재</router-link> / {{ d.batch_code }}</p>
    <div class="pagehead"><div><h1>{{ d.batch_code }} <StatusBadge :value="d.intake_status" /></h1>
      <p class="lead">{{ INTAKE_MODE[d.intake_mode] }} · 원천 {{ d.sources.map((x) => SOURCE_KIND[x.source_kind]).join(', ') }} · 항목 {{ d.fields.length }}개. 이 화면에는 원본 값 열이 없습니다.</p></div></div>
    <ProgressRail :items="rail" label="탑재 절차" />

    <GateBlock v-for="b in d.blocks" :key="b.event_id" :gate="b">
      <template v-if="b.gate_code === 'G1' && op">
        <button v-if="!b.requested" class="ds-btn sm" @click="requestRereview(Number(b.event_id))">보안 담당자에게 재검토 요청</button>
        <span v-else class="sent">✓ 재검토 요청을 보냈습니다 (보안 담당자 처리 대기)</span>
      </template>
    </GateBlock>
    <GateBlock v-if="gate" :gate="gate" />
    <p v-if="msg" role="status" class="okmsg">{{ msg }}</p>
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    <NoticeBlock v-if="loaded" tone="done" label="탑재 완료" :title="`데이터셋 DS-${d.dataset!.dataset_id} 로 탑재되었습니다 (${fmtDate(d.dataset!.loaded_at)}). 이 반입 건은 읽기 전용입니다.`" />

    <div class="cols" style="margin-top:16px">
      <section class="panel">
        <h3>항목과 처리 방식</h3>
        <p class="muted small">처리 방식은 마스킹·합성 두 가지뿐입니다. ‘원본 유지’ 선택지는 없습니다.</p>
        <div v-if="op && !loaded && d.intake_mode === 'source'" class="toolbar small">
          <span>민감 구분별 일괄:</span>
          <template v-for="k in kinds" :key="k"><button class="ds-btn sm" @click="setByKind(k, 'mask')">{{ k }} → 마스킹</button><button class="ds-btn sm" @click="setByKind(k, 'synthetic')">{{ k }} → 합성</button></template>
        </div>
        <table class="ds-table"><thead><tr><th>항목</th><th>민감 구분</th><th>처리 방식</th></tr></thead>
          <tbody><tr v-for="f in d.fields" :key="f.field_id"><td class="mono">{{ f.field_name }}</td><td>{{ f.sensitivity_label }}</td>
            <td><template v-if="op && !loaded && d.intake_mode === 'source'">
              <label class="ds-radio"><input type="radio" :checked="f.treatment === 'mask'" @change="setTreatment(f.field_id, 'mask')" /> 마스킹</label>
              <label class="ds-radio"><input type="radio" :checked="f.treatment === 'synthetic'" @change="setTreatment(f.field_id, 'synthetic')" /> 합성</label></template>
              <span v-else>{{ TREATMENT[f.treatment] }}</span></td></tr></tbody></table>
      </section>
      <section class="panel">
        <h3>변환·점검</h3>
        <div v-if="op && !loaded" class="toolbar">
          <template v-if="d.intake_mode === 'synthetic_all'"><label for="rc">합성 레코드 수</label><input id="rc" v-model.number="recordCount" type="number" min="1" max="500" style="width:90px" /></template>
          <ReasonButton :reason="d.intake_mode === 'source' && !d.importEnabled ? '원천 반입 기능 꺼짐(파일 크기 상한 미설정)' : null" @click="transform">변환 실행</ReasonButton>
          <ReasonButton :reason="!lastRun ? '변환을 먼저 실행하세요' : lastRun.residual ? '이 회차는 점검 완료' : null" @click="validate">잔존 점검 (G0)</ReasonButton>
        </div>
        <table class="ds-table"><thead><tr><th>회차</th><th>레코드</th><th>잔존 점검</th><th>실행</th></tr></thead>
          <tbody><tr v-for="r in d.runs" :key="r.run_id"><td class="mono">#{{ r.run_no }}</td><td>{{ r.records }}</td>
            <td><StatusBadge :value="r.residual?.includes('residual') ? 'residual' : r.residual ? 'pass' : null" :text="r.residual ? undefined : '미점검'" :tone="r.residual ? undefined : 'draft'" /></td>
            <td class="small">{{ r.executed_by }} · {{ fmtDate(r.executed_at) }}</td></tr>
            <tr v-if="!d.runs.length"><td colspan="4" class="empty">변환 회차가 없습니다</td></tr></tbody></table>
      </section>
    </div>

    <section v-if="preview" class="panel" style="margin-top:16px">
      <h3>최신 회차 변환 값 미리보기 (최대 50건)</h3>
      <div class="tablewrap"><table class="ds-table"><thead><tr><th>#</th><th v-for="f in d.fields" :key="f.field_id" class="mono">{{ f.field_name }}</th></tr></thead>
        <tbody><tr v-for="r in preview.records.slice(0, 12)" :key="r.record_no"><td class="mono">{{ r.record_no }}</td><td v-for="f in d.fields" :key="f.field_id"><MaskedValue :value="r[f.field_name]" :treatment="preview.treatments[f.field_name]" /></td></tr></tbody></table></div>
    </section>

    <div class="cols" style="margin-top:16px">
      <section class="panel">
        <h3>보안성 검토 (G1)</h3>
        <p class="muted small">검토는 시스템 밖 조직 절차이며, 결과는 보안 담당자만 입력합니다. IT 담당자·관리자는 재검토 요청만 보낼 수 있습니다.</p>
        <div v-if="s.can('infosec.record') && !loaded" class="formgrid">
          <div class="ds-field"><span class="lbl">결과</span><div><label class="ds-radio"><input v-model="review.result" type="radio" value="pass" /> 통과</label><label class="ds-radio"><input v-model="review.result" type="radio" value="fail" /> 미통과</label></div></div>
          <div class="ds-field"><label for="doc">근거 문서 번호 (필수)</label><input id="doc" v-model="review.docNo" class="ds-input" placeholder="예: SEC-2026-061" /></div>
          <div><ReasonButton kind="primary" :reason="!review.docNo.trim() ? '근거 문서 번호를 입력하세요' : null" @click="sendReview">검토 결과 기록</ReasonButton></div>
        </div>
        <table class="ds-table"><thead><tr><th>결과</th><th>근거 문서</th><th>입력자</th><th>시각</th></tr></thead>
          <tbody><tr v-for="r in d.reviews" :key="r.review_id"><td><StatusBadge :value="r.result" /></td><td>{{ r.doc_no }}</td><td>{{ r.recorded_by }}</td><td class="small">{{ fmtDate(r.reviewed_at) }}</td></tr>
            <tr v-if="!d.reviews.length"><td colspan="4" class="empty">검토 결과가 아직 없습니다</td></tr></tbody></table>
      </section>
      <section v-if="op" class="panel">
        <h3>탑재 승인 (H1)</h3>
        <p class="muted small">승인하면 최신 점검 통과 회차가 실습 데이터셋으로 고정되고, 반입 건당 한 번만 탑재됩니다. 승인 후에는 이 반입 건을 바꿀 수 없습니다.</p>
        <label v-if="!loaded" class="ds-check"><input v-model="confirmLoad" type="checkbox" /> 탑재 후 실습 화면에 이 변환 값이 표시되고 되돌릴 수 없음을 확인했습니다</label>
        <div class="ds-btnbar" style="margin-top:8px"><ReasonButton kind="primary" :reason="approveReason" @click="approve">탑재 승인</ReasonButton></div>
      </section>
    </div>
  </div>
</template>
