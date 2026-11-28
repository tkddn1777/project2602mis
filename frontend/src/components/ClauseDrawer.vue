<script setup lang="ts">
// C3 조문 원문 드로어: 연결 단계와 판을 함께 표시한다. 면책 문구는 두지 않는다 (FR-054)
import { nextTick, ref, watch } from 'vue'
export interface Clause { clause_id?: number; clause_code: string; body: string; document?: string }
const props = defineProps<{ clause: Clause | null; context?: string }>()
const emit = defineEmits<{ close: [] }>()
const closeBtn = ref<HTMLButtonElement>()
watch(() => props.clause, (c) => { if (c) nextTick(() => closeBtn.value?.focus()) })
</script>
<template>
  <div class="drawer-scrim" :class="{ open: !!clause }" @click="emit('close')"></div>
  <aside class="drawer" :class="{ open: !!clause }" role="dialog" aria-modal="true" aria-label="SOP 조문 원문" @keydown.esc="emit('close')">
    <template v-if="clause">
      <header><h3>§ {{ clause.clause_code }}</h3><button ref="closeBtn" class="ds-btn sm" @click="emit('close')">닫기</button></header>
      <div class="body">
        <p class="muted" style="margin:0 0 8px">{{ clause.document }}</p>
        <div class="clause">{{ clause.body }}</div>
        <p class="ro">조문 원문은 읽기 전용입니다.</p>
      </div>
      <footer v-if="context"><b>연결:</b> {{ context }}</footer>
    </template>
  </aside>
</template>
