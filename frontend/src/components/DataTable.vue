<script setup lang="ts">
import StatusBadge from './StatusBadge.vue'
export interface Col { key: string; label: string; badge?: boolean; mono?: boolean; format?: (v: unknown, row: Record<string, unknown>) => string }
defineProps<{ cols: Col[]; rows: Record<string, unknown>[]; empty?: string }>()
</script>
<template>
  <div class="tablewrap">
    <table class="ds-table">
      <thead><tr><th v-for="c in cols" :key="c.key">{{ c.label }}</th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in rows" :key="i">
          <td v-for="c in cols" :key="c.key" :class="{ mono: c.mono }">
            <StatusBadge v-if="c.badge" :value="r[c.key] as string" />
            <template v-else>{{ c.format ? c.format(r[c.key], r) : (r[c.key] ?? '-') }}</template>
          </td>
        </tr>
        <tr v-if="!rows.length"><td :colspan="cols.length" class="empty">{{ empty ?? '표시할 항목이 없습니다' }}</td></tr>
      </tbody>
    </table>
  </div>
</template>
