<script setup lang="ts">
// C1 진행 표시: 단계 상태를 번호·글자로 보인다 (색은 보조)
// 2차 (FR-241~243, R2-4): 제출한 단계는 '완료' 대신 정답(✓)·오답·재시도 권장(!)·제출함(서술). 아이콘은 aria-hidden, 글자가 주
export interface RailItem { key: string | number; label: string; state: 'done' | 'current' | 'blocked' | 'todo' | 'correct' | 'incorrect' | 'submitted'; note?: string; current?: boolean }
defineProps<{ items: RailItem[]; label?: string; readonly?: boolean }>()
defineEmits<{ select: [key: string | number] }>()
const TEXT = { done: '완료', current: '진행 중', blocked: '차단', todo: '대기', correct: '정답', incorrect: '오답·재시도 권장', submitted: '제출함' }
const ICON: Partial<Record<RailItem['state'], string>> = { correct: '✓', incorrect: '!' }
</script>
<template>
  <div class="rail-host">
    <span v-if="label" class="role">{{ label }}</span>
    <ol class="ds-rail" :class="{ readonly }" :aria-label="label ?? '진행 단계'">
      <li v-for="(it, i) in items" :key="it.key" :data-state="it.state" :aria-current="it.state === 'current' || it.current ? 'step' : undefined" @click="$emit('select', it.key)">
        <span class="n">{{ i + 1 }}</span><span>{{ it.label }}</span>
        <span class="st"><span v-if="ICON[it.state]" class="ico" aria-hidden="true">{{ ICON[it.state] }}</span>{{ it.note ?? TEXT[it.state] }}</span>
      </li>
    </ol>
  </div>
</template>
