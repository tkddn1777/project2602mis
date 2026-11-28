<script setup lang="ts">
// A1 AI 공급원 보안성 검토·전송 기록 (FR-055, FR-084, T126). 결과 입력과 전송 기록 열람은 보안 담당자만, IT 담당자는 현황 조회만
import { computed, onMounted, ref } from 'vue'
import { api, post } from '../api/client'
import { fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import ReasonButton from '../components/ReasonButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
const s = useSession()
const reviews = ref<Record<string, unknown>[]>([])
const tx = ref<Record<string, unknown>[]>([])
const form = ref({ providerKey: 'test-llm', result: 'pass', docNo: '' })
const msg = ref(''); const err = ref('')
const open = ref<number | null>(null)
const canRecord = computed(() => s.can('infosec.record'))
const latest = computed(() => reviews.value.filter((r) => Number(r.is_latest)))
async function load() {
  reviews.value = await api('/llm-provider-reviews')
  if (s.can('llm.audit')) tx.value = await api('/llm-transmissions?limit=100')
}
onMounted(load)
async function record() {
  msg.value = ''; err.value = ''
  try { await post('/llm-provider-reviews', form.value); msg.value = '검토 결과를 기록했습니다. 입력자·시각이 함께 남습니다.'; form.value.docNo = ''; await load() } catch (e) { err.value = (e as Error).message }
}
const pretty = (p: unknown) => { try { return JSON.stringify(JSON.parse(String(p)), null, 2) } catch { return String(p) } }
</script>
<template>
  <div class="page">
    <h1>AI 공급원 보안성 검토 · 전송 기록</h1>
    <p class="lead">AI 로는 탑재된 변환 값, SOP 조문, 신입사원의 제출과 질문만 보냅니다. 공급원의 최신 보안성 검토가 ‘통과’일 때만 전송하고, 아니면 피드백은 조문 원문으로 대체되고 서술 항목은 평가 보류됩니다.</p>
    <div class="tiles" style="margin-bottom:16px">
      <div v-for="r in latest" :key="String(r.review_id)" class="tile"><div class="l mono">{{ r.provider_key }}</div><div class="n" style="font-size:18px"><StatusBadge :value="String(r.result)" /></div><div class="l">근거 {{ r.doc_no }} · {{ fmtDate(r.reviewed_at) }}</div></div>
    </div>
    <section v-if="canRecord" class="panel" style="margin-bottom:16px">
      <h3>검토 결과 입력 (보안 담당자)</h3>
      <div class="formgrid">
        <div class="ds-field"><label for="pk">공급원 식별자</label><input id="pk" v-model="form.providerKey" class="ds-input" /></div>
        <div class="ds-field"><span class="lbl">결과</span><div><label class="ds-radio"><input v-model="form.result" type="radio" value="pass" /> 통과</label><label class="ds-radio"><input v-model="form.result" type="radio" value="fail" /> 미통과</label></div></div>
        <div class="ds-field"><label for="dn">근거 문서 번호 (필수)</label><input id="dn" v-model="form.docNo" class="ds-input" placeholder="예: SEC-2026-061" /></div>
      </div>
      <div class="ds-btnbar" style="margin-top:12px"><ReasonButton kind="primary" :reason="!form.docNo.trim() ? '근거 문서 번호를 입력하세요' : null" @click="record">기록</ReasonButton></div>
      <p v-if="msg" role="status" class="muted">{{ msg }}</p><p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    </section>
    <p v-else><span class="ds-badge wait">조회 전용</span> 검토 결과 입력과 전송 기록 열람은 보안 담당자만 할 수 있습니다.</p>
    <div class="section-title"><h2>검토 이력</h2><span>추가만 가능하며 수정·삭제할 수 없습니다</span></div>
    <div class="tablewrap"><table class="ds-table"><thead><tr><th>#</th><th>공급원</th><th>결과</th><th>근거 문서</th><th>입력자</th><th>시각</th><th>유효</th></tr></thead>
      <tbody><tr v-for="r in reviews" :key="String(r.review_id)"><td class="mono">{{ r.review_id }}</td><td class="mono">{{ r.provider_key }}</td><td><StatusBadge :value="String(r.result)" /></td><td>{{ r.doc_no }}</td><td>{{ r.recorded_by }}</td><td class="small">{{ fmtDate(r.reviewed_at) }}</td><td>{{ Number(r.is_latest) ? '최신' : '-' }}</td></tr></tbody></table></div>
    <template v-if="s.can('llm.audit')">
      <div class="section-title"><h2>AI 전송 기록 (감사)</h2><span>실제로 보낸 내용 그대로입니다 · 최근 100건</span></div>
      <div class="tablewrap"><table class="ds-table"><thead><tr><th>#</th><th>공급원</th><th>용도</th><th>대상</th><th>결과</th><th>시각</th><th>전송 내용</th></tr></thead>
        <tbody><template v-for="t in tx" :key="String(t.transmission_id)">
          <tr><td class="mono">{{ t.transmission_id }}</td><td class="mono">{{ t.provider_key }}</td><td>{{ t.purpose === 'feedback' ? '피드백' : '서술 평가' }}</td><td class="mono small">{{ t.turn_id ? '턴 #' + t.turn_id : '채점 행 #' + t.line_id }}</td>
            <td><StatusBadge :value="String(t.result)" /></td><td class="small">{{ fmtDate(t.sent_at) }}</td>
            <td><button class="ds-btn sm" :aria-expanded="open === t.transmission_id" @click="open = open === t.transmission_id ? null : Number(t.transmission_id)">{{ open === t.transmission_id ? '접기' : '보기' }}</button></td></tr>
          <tr v-if="open === t.transmission_id"><td colspan="7"><pre class="payload">{{ pretty(t.payload) }}</pre></td></tr>
        </template></tbody></table></div>
    </template>
  </div>
</template>
<style scoped>.payload{white-space:pre-wrap;font-family:var(--font-mono);font-size:12px;background:var(--surface-2);padding:12px;border-radius:var(--r-md);max-height:360px;overflow:auto;margin:0}</style>
