<script setup lang="ts">
// 역할에 맞지 않는 경로 진입 차단 (ui-routes 공통 규칙): 사유와 필요한 역할을 글자로 보인다
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import { ROLE_LABEL } from '../api/labels'
import { useSession } from '../stores/session'
import NoticeBlock from '../components/NoticeBlock.vue'
const s = useSession()
const route = useRoute()
const matrix = ref<{ key: string; roles: string[] }[]>([])
onMounted(async () => { matrix.value = (await api<{ matrix: { permissions: { key: string; roles: string[] }[] } }>('/dashboard/features')).matrix.permissions })
const need = computed(() => String(route.query.need ?? '').split(',').filter(Boolean))
const roles = computed(() => [...new Set(matrix.value.filter((m) => need.value.includes(m.key)).flatMap((m) => m.roles))])
const canSwitch = computed(() => roles.value.filter((r) => s.me?.roles.includes(r)))
</script>
<template>
  <div class="page">
    <h1>이 화면을 열 수 없습니다</h1>
    <NoticeBlock label="권한 없음" :title="s.me ? `현재 역할(${ROLE_LABEL[s.me.activeRole]})에는 이 화면의 권한이 없습니다.` : '로그인이 필요한 화면입니다.'">
      <p>필요한 역할: {{ roles.map((r) => ROLE_LABEL[r]).join(', ') || '-' }}</p>
      <p v-if="canSwitch.length">보유한 역할 중 <b>{{ canSwitch.map((r) => ROLE_LABEL[r]).join(', ') }}</b>(으)로 전환하면 열 수 있습니다. 오른쪽 위 ‘활성 역할’에서 전환하세요.</p>
      <p v-else>역할이 필요하면 IT 담당자에게 역할 부여를 요청하세요.</p>
      <router-link to="/" class="ds-btn sm">대시보드로</router-link>
    </NoticeBlock>
  </div>
</template>
