<script setup lang="ts">
// 게이트가 아닌 차단·안내 (권한 없음, 기능 꺼짐, 저장 실패 등). 닫을 수 없고 글자로 사유를 보인다 (토스트 금지, FR-041)
import { onMounted, ref } from 'vue'
withDefaults(defineProps<{ title: string; tone?: 'block' | 'wait' | 'done'; label?: string }>(), { tone: 'block', label: '' })
const el = ref<HTMLElement>()
onMounted(() => el.value?.focus())
</script>
<template>
  <div ref="el" class="notice" :class="tone" :role="tone === 'block' ? 'alert' : 'status'" tabindex="-1">
    <strong><span v-if="label" class="ds-badge" :class="tone">{{ label }}</span> {{ title }}</strong>
    <div class="body"><slot /></div>
  </div>
</template>
<style scoped>
.notice{border:1px solid var(--border);border-left:4px solid var(--border-strong);border-radius:var(--r-md);padding:var(--sp-3) var(--sp-4);background:var(--surface);margin:var(--sp-3) 0}
.notice.block{border-color:var(--block-border);border-left-color:var(--block-strong);background:var(--block-bg)}
.notice.wait{border-color:var(--wait-border);border-left-color:var(--wait-fg);background:var(--wait-bg)}
.notice strong{display:flex;gap:8px;align-items:center;font-size:14.5px}
.notice .body{font-size:14px;color:var(--text-2);margin-top:4px}
.notice .body:empty{display:none}
</style>
