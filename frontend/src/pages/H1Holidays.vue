<script setup lang="ts">
// H1 공휴일 관리 (A24, T145): 3영업일 지연 계산에서 토·일과 이 목록을 뺀다. 등록·삭제는 IT 담당자만, 조회는 전체
import { onMounted, ref } from 'vue'
import { api, post, del } from '../api/client'
import { fmtDate } from '../api/labels'
import { useSession } from '../stores/session'
import ReasonButton from '../components/ReasonButton.vue'
const s = useSession()
const list = ref<{ holiday_date: string; name: string; registered_by: string; registered_at: string }[]>([])
const date = ref(''); const name = ref(''); const msg = ref('')
const load = async () => { list.value = await api('/holidays') }
onMounted(load)
async function add() { msg.value = ''; try { await post('/holidays', { date: date.value, name: name.value }); date.value = ''; name.value = ''; msg.value = '등록했습니다'; await load() } catch (e) { msg.value = (e as Error).message } }
async function remove(d: string) { await del('/holidays/' + d); await load() }
</script>
<template>
  <div class="page">
    <h1>공휴일 관리</h1>
    <p class="lead">평가 보류·이의 건의 3영업일 지연 계산에서 토·일과 이 목록의 날짜를 뺍니다. 목록이 비어 있으면 토·일만 뺍니다.</p>
    <div v-if="s.can('holiday.manage')" class="panel toolbar">
      <label for="hd">날짜</label><input id="hd" v-model="date" type="date" />
      <label for="hn">이름</label><input id="hn" v-model="name" placeholder="예: 성탄절" />
      <ReasonButton kind="primary" :reason="!date || !name ? '날짜와 이름을 입력하세요' : null" @click="add">등록</ReasonButton>
      <span v-if="msg" role="status" class="muted">{{ msg }}</span>
    </div>
    <p v-else><span class="ds-badge wait">조회 전용</span> 공휴일 등록·삭제는 IT 담당자만 할 수 있습니다.</p>
    <div class="tablewrap"><table class="ds-table"><thead><tr><th>날짜</th><th>이름</th><th>등록자</th><th>등록 시각</th><th v-if="s.can('holiday.manage')">삭제</th></tr></thead>
      <tbody><tr v-for="h in list" :key="h.holiday_date"><td class="mono">{{ String(h.holiday_date).slice(0, 10) }}</td><td>{{ h.name }}</td><td>{{ h.registered_by }}</td><td class="small">{{ fmtDate(h.registered_at) }}</td>
        <td v-if="s.can('holiday.manage')"><button class="ds-btn sm" @click="remove(String(h.holiday_date).slice(0, 10))">삭제</button></td></tr>
        <tr v-if="!list.length"><td colspan="5" class="empty">등록된 공휴일이 없습니다</td></tr></tbody></table></div>
  </div>
</template>
