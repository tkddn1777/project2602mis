<script setup lang="ts">
// 비식별 탑재 목록과 새 반입 건 (US3). 원천 반입은 원본 파일 크기 상한이 설정되지 않으면 꺼진다 (T005)
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, post } from '../api/client'
import { INTAKE_MODE, SOURCE_KIND, fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import StatusBadge from '../components/StatusBadge.vue'
import ReasonButton from '../components/ReasonButton.vue'
import NoticeBlock from '../components/NoticeBlock.vue'
const s = useSession()
const router = useRouter()
const list = ref<Record<string, unknown>[]>([])
const show = ref(false)
const mode = ref<'synthetic_all' | 'source'>('synthetic_all')
const sourceKind = ref('work_history')
const fields = ref([{ name: 'employee_name', kind: 'personal' }, { name: 'monthly_salary', kind: 'amount' }])
const err = ref('')
const KINDS: Record<string, string> = { personal: '개인 식별', resident_no: '주민등록번호', phone: '전화번호', account_no: '계좌번호', email: '이메일', amount: '금액', date: '일자', general: '일반' }
onMounted(async () => { list.value = await api('/intake-batches') })
const reason = computed(() => mode.value === 'synthetic_all' && fields.value.some((f) => !/^[a-z][a-z0-9_]*$/.test(f.name)) ? '항목 이름은 영문 소문자·숫자·_ 입니다' : null)
async function create() {
  err.value = ''
  try { const r = await post<{ batchId: number }>('/intake-batches', { mode: mode.value, sourceKind: sourceKind.value, fields: mode.value === 'synthetic_all' ? fields.value : [] }); router.push(`/intake/${r.batchId}`) }
  catch (e) { err.value = (e as Error).message }
}
</script>
<template>
  <div class="page">
    <div class="pagehead"><div><h1>비식별 탑재</h1><p class="lead">원천 데이터를 마스킹·합성으로 변환하고, 잔존 점검(G0)과 보안성 검토(G1)를 통과한 회차만 실습 환경에 탑재합니다. 원본 값은 어디에도 저장·표시되지 않습니다.</p></div>
      <button v-if="s.can('intake.operate')" class="ds-btn primary" @click="show = !show">새 반입 건</button></div>
    <section v-if="show" class="panel" style="margin-bottom:16px">
      <h3>새 반입 건</h3>
      <div class="ds-field"><span class="lbl">반입 방식</span><div>
        <label class="ds-radio"><input v-model="mode" type="radio" value="synthetic_all" /> 전량 합성 (처리 방식 선택 단계 건너뜀)</label>
        <label class="ds-radio"><input v-model="mode" type="radio" value="source" /> 원천 반입</label></div></div>
      <template v-if="mode === 'source'">
        <NoticeBlock tone="wait" label="기능 꺼짐" title="원본 파일 크기 상한(INTAKE_MAX_FILE_BYTES)이 설정되지 않아 원천 반입이 꺼져 있을 수 있습니다.">수치 출처가 없는 상한은 기본값을 두지 않습니다(원칙 IV). 서버가 꺼짐 상태이면 생성 시 사유를 알려 줍니다.</NoticeBlock>
        <div class="ds-field" style="max-width:280px"><label for="sk">원천 종류</label><select id="sk" v-model="sourceKind" class="ds-select"><option v-for="(l, k) in SOURCE_KIND" v-show="k !== 'synthetic'" :key="k" :value="k">{{ l }}</option></select></div>
      </template>
      <template v-else>
        <p class="muted small">합성할 항목과 민감 구분을 정합니다. 값은 민감 구분에 맞는 가상 값으로 생성됩니다.</p>
        <div v-for="(f, i) in fields" :key="i" class="toolbar">
          <input v-model="f.name" :aria-label="`항목 ${i + 1} 이름`" placeholder="field_name" />
          <select v-model="f.kind" :aria-label="`항목 ${i + 1} 민감 구분`"><option v-for="(l, k) in KINDS" :key="k" :value="k">{{ l }}</option></select>
          <button class="ds-btn sm" :aria-disabled="fields.length <= 1" @click="fields.length > 1 && fields.splice(i, 1)">삭제</button>
        </div>
        <button class="ds-btn sm" @click="fields.push({ name: '', kind: 'general' })">항목 추가</button>
      </template>
      <div class="ds-btnbar" style="margin-top:12px"><ReasonButton kind="primary" :reason="reason" @click="create">반입 건 만들기</ReasonButton></div>
      <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    </section>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>반입 건</th><th>방식</th><th>원천</th><th>항목 수</th><th>변환 회차</th><th>상태</th><th>탑재 데이터셋</th><th>생성</th></tr></thead>
      <tbody><tr v-for="b in list" :key="String(b.batch_id)">
        <td class="mono"><router-link :to="`/intake/${b.batch_id}`">{{ b.batch_code }}</router-link></td><td>{{ INTAKE_MODE[String(b.intake_mode)] }}</td>
        <td>{{ String(b.sources ?? '').split(',').map((k) => SOURCE_KIND[k] ?? k).join(', ') }}</td><td>{{ b.field_count }}</td><td>{{ b.run_count }}</td>
        <td><StatusBadge :value="String(b.intake_status)" /></td><td class="mono">{{ b.dataset_id ? 'DS-' + b.dataset_id : '-' }}</td><td class="small">{{ fmtDate(b.created_at) }}</td>
      </tr><tr v-if="!list.length"><td colspan="8" class="empty">반입 건이 없습니다</td></tr></tbody>
    </table></div>
  </div>
</template>
