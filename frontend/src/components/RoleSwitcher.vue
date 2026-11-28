<script setup lang="ts">
// 역할 전환 (FR-002, T136): 역할이 둘 이상이면 현재 역할과 전환 수단을 헤더에 둔다. 전환하면 S0 로 이동한다
import { useRouter } from 'vue-router'
import { ROLE_LABEL } from '../api/labels'
import { useSession } from '../stores/session'
const s = useSession()
const router = useRouter()
async function change(e: Event) { await s.switchRole((e.target as HTMLSelectElement).value); router.push('/work') }
</script>
<template>
  <span v-if="s.me" class="roleswitch">
    <template v-if="s.me.roles.length > 1">
      <label for="role-sw" class="muted">활성 역할</label>
      <select id="role-sw" :value="s.me.activeRole" @change="change"><option v-for="r in s.me.roles" :key="r" :value="r">{{ ROLE_LABEL[r] }}</option></select>
    </template>
    <span v-else class="ds-badge done">{{ ROLE_LABEL[s.me.activeRole] }}</span>
  </span>
</template>
<style scoped>.roleswitch{display:inline-flex;gap:6px;align-items:center}</style>
