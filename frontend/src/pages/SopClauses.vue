<script setup lang="ts">
// SOP 조문 검색·원문 (FR-022, FR-054). 피드백과 채점의 근거가 되는 사규 원문이다
import { onMounted, ref } from 'vue'
import { api } from '../api/client'
import { JOB_LABEL } from '../api/labels'
const list = ref<{ clause_id: number; document: string; clause_code: string; body: string; linked_steps: number }[]>([])
const q = ref(''); const job = ref('')
const load = async () => { list.value = await api(`/sop-clauses?q=${encodeURIComponent(q.value)}&job=${job.value}`) }
onMounted(load)
</script>
<template>
  <div class="page">
    <h1>SOP 조문</h1>
    <p class="lead">디지털 사수 피드백과 채점은 단계에 연결된 이 조문만 근거로 씁니다. (시험용 규정)</p>
    <form class="toolbar" role="search" @submit.prevent="load">
      <label for="sq">검색</label><input id="sq" v-model="q" placeholder="조문 번호·내용" />
      <select v-model="job" aria-label="직무" @change="load"><option value="">전체 직무</option><option v-for="(l, k) in JOB_LABEL" :key="k" :value="k">{{ l }}</option></select>
      <button class="ds-btn">검색</button>
    </form>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>문서</th><th>조문</th><th>내용</th><th>연결 단계</th></tr></thead>
      <tbody><tr v-for="c in list" :key="c.clause_id"><td class="small">{{ c.document }}</td><td class="mono"><span class="ds-cite"><span class="sec">§</span>{{ c.clause_code }}</span></td><td>{{ c.body }}</td><td>{{ c.linked_steps }}</td></tr>
        <tr v-if="!list.length"><td colspan="4" class="empty">조문이 없습니다</td></tr></tbody>
    </table></div>
  </div>
</template>
