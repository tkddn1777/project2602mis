<script setup lang="ts">
// C5 상태 글자 배지 (FR-081): 색만으로 상태를 전하지 않는다
import { computed } from 'vue'
import { STATUS } from '../api/labels'
const props = defineProps<{ value: string | number | null | undefined; text?: string; tone?: string }>()
const s = computed(() => STATUS[String(props.value)] ?? { text: props.text ?? String(props.value ?? '-'), tone: props.tone ?? 'done' })
</script>
<template><span class="ds-badge" :class="props.tone ?? s.tone">{{ props.text ?? s.text }}</span></template>
