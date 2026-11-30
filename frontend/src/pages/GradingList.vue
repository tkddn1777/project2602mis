<script setup lang="ts">
// 채점 결과 목록 (US4, T144): 신입사원 본인 결과만. 당시 판·배점 기준으로 다시 열람한다 (FR-067).
// 점수는 미채점(G6)·보류(G7)·이의 대기와 섞지 않고 상태 배지로 먼저 보인다.
import { onMounted, ref } from 'vue'
import { useSession } from '../stores/session'
import { api } from '../api/client'
import { fmtDate } from '../api/labels'
import StatusBadge from '../components/StatusBadge.vue'
interface Row { grading_id: number; run_id: number; code: string; title: string; version_no: number; mission_no: number; submitted_at: string; confirmed_at: string | null; display_status: string; expert_confirmed: number; score: number | null; max_score: number | null; test_mode?: number }
const rows = ref<Row[] | null>(null)
const err = ref('')
// 시험 환경의 관리자는 본인 시험 결과만 (?mine=1, FR-213). 관리 목록은 채점 관리 화면에서 본다
const ses = useSession()
onMounted(async () => { try { rows.value = await api<Row[]>(ses.me?.activeRole === 'admin' ? '/mission-gradings?mine=1' : '/mission-gradings') } catch (e) { err.value = (e as Error).message } })
</script>
<template>
  <div class="page">
    <h1>채점 결과</h1>
    <p class="lead">최종 제출한 실습의 미션별 결과입니다. 결과를 확인하거나, 판정이 잘못됐다고 생각하면 확인 전에 한 번 신고할 수 있습니다.</p>
    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>
    <div v-if="rows" class="tablewrap"><table class="ds-table">
      <thead><tr><th>#</th><th>시나리오</th><th>판</th><th>미션</th><th>제출</th><th>상태</th><th>객관 점수</th><th>확인</th><th></th></tr></thead>
      <tbody>
        <tr v-for="r in rows" :key="r.grading_id">
          <td class="mono">{{ r.grading_id }} <span v-if="r.test_mode" class="ds-badge wait">시험 모드</span></td><td><span class="mono">{{ r.code }}</span> {{ r.title }}</td><td class="mono">v{{ r.version_no }}</td><td>미션 {{ r.mission_no }}</td>
          <td class="small">{{ fmtDate(r.submitted_at) }}</td>
          <td><StatusBadge :value="r.display_status" /> <span v-if="r.expert_confirmed" class="ds-badge done">전문가 확정 반영</span></td>
          <td>{{ r.display_status === 'ungraded_g6' ? '-' : `${r.score ?? 0} / ${r.max_score ?? 0}` }}</td>
          <td><span v-if="r.confirmed_at" class="ds-badge done">확인 완료</span><span v-else class="ds-badge wait">미확인</span></td>
          <td><router-link :to="`/gradings/${r.grading_id}`" class="ds-btn sm">자세히</router-link></td>
        </tr>
        <tr v-if="!rows.length"><td colspan="9" class="empty">채점 결과가 없습니다. 실습을 최종 제출하면 여기에 나타납니다.</td></tr>
      </tbody>
    </table></div>
  </div>
</template>
