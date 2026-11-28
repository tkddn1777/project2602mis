<script setup lang="ts">
// S0 작업 목록 (FR-002, FR-005, T044): 활성 역할의 작업만 보이고, 다른 역할이 보낸 요청이 맨 위에 온다
import { onMounted, ref } from 'vue'
import { api } from '../api/client'
import { ROLE_LABEL } from '../api/labels'
import { useSession } from '../stores/session'
interface Item { kind: string; title: string; detail: string; route: string; count: number; tone?: string }
const s = useSession()
const items = ref<Item[] | null>(null)
onMounted(async () => { items.value = await api<Item[]>('/worklist') })
</script>
<template>
  <div class="page">
    <h1>작업 목록</h1>
    <p class="lead"><span class="ds-badge done">{{ ROLE_LABEL[s.me!.activeRole] }}</span> 역할의 작업입니다. 다른 역할이 보낸 요청이 맨 위에 보입니다.
      <template v-if="s.me!.roles.length > 1"> 다른 역할의 작업은 오른쪽 위에서 역할을 전환하면 보입니다.</template></p>
    <ul v-if="items" class="worklist big">
      <li v-for="(w, i) in items" :key="i" :class="{ req: w.kind === 'request' }">
        <div>
          <span v-if="w.kind === 'request'" class="ds-badge wait">받은 요청</span>
          <span v-else-if="w.tone" class="ds-badge" :class="w.tone">{{ w.tone === 'block' ? '차단' : '대기' }}</span>
          <router-link :to="w.route"><strong>{{ w.title }}</strong></router-link>
          <div class="muted small">{{ w.detail }}</div>
        </div>
        <strong v-if="w.kind !== 'request'">{{ w.count }}건</strong>
      </li>
      <li v-if="!items.length" class="muted">처리할 작업이 없습니다</li>
    </ul>
    <p v-else class="muted">불러오는 중…</p>
  </div>
</template>
