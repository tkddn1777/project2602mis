<script setup lang="ts">
// C3 조문 원문 드로어: 연결 단계와 판을 함께 표시한다. 면책 문구는 두지 않는다 (FR-054)
// 2차 (FR-302·303, R2-10): 머리글(닫기 버튼)은 늘 화면 안에 고정, 본문만 스크롤. 닫히면 패널을 연 요소(근거 칩)로 초점을 돌린다
import { nextTick, ref, watch } from 'vue'
export interface Clause { clause_id?: number; clause_code: string; body: string; document?: string }
const props = defineProps<{ clause: Clause | null; context?: string }>()
const emit = defineEmits<{ close: [] }>()
const closeBtn = ref<HTMLButtonElement>()
let opener: HTMLElement | null = null
watch(() => props.clause, (c, prev) => {
  if (c && !prev) { opener = document.activeElement instanceof HTMLElement ? document.activeElement : null; nextTick(() => closeBtn.value?.focus()) }
  if (!c && prev) { const o = opener; opener = null; if (o?.isConnected) nextTick(() => o.focus()) }
})
</script>
<template>
  <div class="drawer-scrim" :class="{ open: !!clause }" @click="emit('close')"></div>
  <aside class="drawer clause-drawer" :class="{ open: !!clause }" role="dialog" aria-modal="true" aria-label="SOP 조문 원문" @keydown.esc="emit('close')">
    <template v-if="clause">
      <header><h3>§ {{ clause.clause_code }}</h3><button ref="closeBtn" class="ds-btn sm close" @click="emit('close')">닫기</button></header>
      <div class="body">
        <p class="muted" style="margin:0 0 8px">{{ clause.document }}</p>
        <div class="clause">{{ clause.body }}</div>
        <p class="ro">조문 원문은 읽기 전용입니다.</p>
      </div>
      <footer v-if="context"><b>연결:</b> {{ context }}</footer>
    </template>
  </aside>
</template>
<style scoped>
.clause-drawer{width:min(440px,100vw);max-width:100vw;height:100dvh;box-sizing:border-box}
.clause-drawer header{position:sticky;top:0;z-index:1;background:var(--surface);gap:var(--sp-3);flex-wrap:nowrap}
.clause-drawer header h3{min-width:0;overflow-wrap:anywhere}
.clause-drawer .close{flex:none}
.clause-drawer .body{min-height:0}
</style>
