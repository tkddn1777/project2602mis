<script setup lang="ts">
// C3 근거 조문 칩: 한 번의 선택으로 화면 전환 없이 원문을 연다 (FR-054)
defineProps<{ code: string; unlinked?: boolean }>()
defineEmits<{ open: [] }>()
</script>
<template>
  <button type="button" class="ds-cite" :class="{ unlinked }" :aria-label="`조문 ${code} 원문 보기`" @click="$emit('open')"><span class="sec">§</span>{{ code }}</button>
</template>
