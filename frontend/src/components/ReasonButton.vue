<script setup lang="ts">
// C4 사유가 붙는 비활성 버튼 (FR-042): disabled 대신 aria-disabled 로 포커스를 유지하고 사유를 글자로 보인다
// 2차 (FR-281·282, R2-8): 사유는 늘 보이되, 사용자가 누르기(시도) 전에는 중립 안내 모양, 누른 뒤에는 오류 모양.
//   focusTarget 이 있으면 누른 뒤 그 원인 위치로 초점을 옮긴다. resetKey 가 바뀌면(단계 전환) 시도 상태를 지운다.
import { ref, watch } from 'vue'
const props = defineProps<{ reason?: string | null; gate?: string; kind?: 'primary' | 'quiet' | ''; size?: 'sm' | 'lg' | ''; focusTarget?: string; resetKey?: unknown }>()
const emit = defineEmits<{ click: [] }>()
const id = `why-${Math.random().toString(36).slice(2, 8)}`
const attempted = ref(false)
watch(() => props.resetKey, () => { attempted.value = false })
watch(() => props.reason, (r) => { if (!r) attempted.value = false })
const onClick = () => {
  if (!props.reason) { attempted.value = false; return emit('click') }
  attempted.value = true
  if (props.focusTarget) (document.querySelector(props.focusTarget) as HTMLElement | null)?.focus()
}
</script>
<template>
  <span class="ds-c4">
    <button class="ds-btn" :class="[kind, size]" :aria-disabled="!!reason" :aria-describedby="reason ? id : undefined" @click="onClick"><slot /></button>
    <span v-if="reason" :id="id" class="why" :class="{ err: attempted }" :role="attempted ? 'alert' : undefined"><span v-if="gate" class="gid">{{ gate }}</span>{{ reason }}</span>
  </span>
</template>
