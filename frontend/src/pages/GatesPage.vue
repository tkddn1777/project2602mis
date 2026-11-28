<script setup lang="ts">
// 통제 지점(G0~G9) 현황과 이벤트 이력. 해제 버튼은 어디에도 없다 (원칙 II, FR-043)
import { onMounted, ref } from 'vue'
import { api } from '../api/client'
import { fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import StatusBadge from '../components/StatusBadge.vue'
const s = useSession()
const gates = ref<Record<string, unknown>[]>([])
const events = ref<Record<string, unknown>[]>([])
const TYPE: Record<string, string> = { A: '본인 해소', B: '요청형', C: '재시도·대체', D: '전문가 확정' }
onMounted(async () => {
  gates.value = await api('/gates')
  if (s.can('audit.read') || s.can('grading.admin.read') || s.can('completion.manage')) events.value = await api('/gate-events')
})
</script>
<template>
  <div class="page">
    <h1>통제 지점 (게이트 G0~G9)</h1>
    <p class="lead">조건을 충족하지 못하면 진행이나 특정 출력을 막는 10개의 통제 지점입니다. 해제는 정당한 해소 행위(재변환 통과, 검토 통과, 전문가 확정 등)의 결과로만 일어나며 관리자를 포함한 어떤 역할도 직접 해제할 수 없습니다.</p>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>게이트</th><th>이름</th><th>단계</th><th>해제 유형</th><th>표준 문구</th><th>해제 주체</th><th>현재 차단</th><th>해소된 기록</th></tr></thead>
      <tbody><tr v-for="g in gates" :key="String(g.gate_code)">
        <td class="mono"><strong>{{ g.gate_code }}</strong></td><td>{{ g.gate_name }}</td><td class="mono">{{ g.process_step }}</td>
        <td>{{ g.release_type }} · {{ TYPE[String(g.release_type)] }}</td><td>{{ g.standard_message }}</td><td class="small">{{ g.releaser }}</td>
        <td><StatusBadge :value="1" :text="Number(g.current_blocks) ? g.current_blocks + '건' : '없음'" :tone="Number(g.current_blocks) ? 'block' : 'done'" /></td><td>{{ g.cleared_events }}건</td>
      </tr></tbody>
    </table></div>
    <template v-if="events.length">
      <div class="section-title"><h2>게이트 이벤트 이력</h2><span>발생·해제 시각과 사유가 보존됩니다 (FR-044)</span></div>
      <div class="tablewrap"><table class="ds-table">
        <thead><tr><th>#</th><th>게이트</th><th>대상</th><th>사유</th><th>발생</th><th>해소</th><th>해소자</th><th>요청</th></tr></thead>
        <tbody><tr v-for="e in events" :key="String(e.event_id)">
          <td class="mono">{{ e.event_id }}</td><td class="mono">{{ e.gate_code }}</td><td class="mono small">{{ e.subject_type }} #{{ e.subject_id }}</td><td class="small">{{ e.detail }}</td>
          <td class="small">{{ fmtDate(e.raised_at) }}</td><td><StatusBadge :value="1" :text="e.cleared_at ? fmtDate(e.cleared_at) : '열림'" :tone="e.cleared_at ? 'done' : 'block'" /></td>
          <td>{{ e.cleared_by ?? '-' }}</td><td class="small">{{ e.requests ?? '-' }}</td>
        </tr></tbody>
      </table></div>
    </template>
  </div>
</template>
