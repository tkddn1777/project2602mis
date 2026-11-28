<script setup lang="ts">
// C1 진행 표시: 단계 상태를 번호·글자로 보인다 (색은 보조)
export interface RailItem { key: string | number; label: string; state: 'done' | 'current' | 'blocked' | 'todo'; note?: string }
defineProps<{ items: RailItem[]; label?: string; readonly?: boolean }>()
defineEmits<{ select: [key: string | number] }>()
const TEXT = { done: '완료', current: '진행 중', blocked: '차단', todo: '대기' }
</script>
<template>
  <div class="rail-host">
    <span v-if="label" class="role">{{ label }}</span>
    <ol class="ds-rail" :class="{ readonly }" :aria-label="label ?? '진행 단계'">
      <li v-for="(it, i) in items" :key="it.key" :data-state="it.state" :aria-current="it.state === 'current' ? 'step' : undefined" @click="$emit('select', it.key)">
        <span class="n">{{ i + 1 }}</span><span>{{ it.label }}</span><span class="st">{{ it.note ?? TEXT[it.state] }}</span>
      </li>
    </ol>
  </div>
</template>
