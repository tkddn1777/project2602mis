<script setup lang="ts">
// C4 사유가 붙는 비활성 버튼 (FR-042): disabled 대신 aria-disabled 로 포커스를 유지하고 사유를 글자로 보인다
const props = defineProps<{ reason?: string | null; gate?: string; kind?: 'primary' | 'quiet' | ''; size?: 'sm' | 'lg' | '' }>()
const emit = defineEmits<{ click: [] }>()
const id = `why-${Math.random().toString(36).slice(2, 8)}`
const onClick = () => { if (!props.reason) emit('click') }
</script>
<template>
  <span class="ds-c4">
    <button class="ds-btn" :class="[kind, size]" :aria-disabled="!!reason" :aria-describedby="reason ? id : undefined" @click="onClick"><slot /></button>
    <span v-if="reason" :id="id" class="why"><span v-if="gate" class="gid">{{ gate }}</span>{{ reason }}</span>
  </span>
</template>
