<script setup lang="ts">
// C6 마스킹·합성 값 셀: 변환 값만 보이고 처리 방식을 글자로 표시한다 (원본 값 열 없음)
defineProps<{ value: string | null | undefined; treatment?: string }>()
</script>
<template>
  <span class="ds-synth"><span class="ds-mask">{{ value ?? '-' }}</span><span v-if="treatment" class="mk">{{ treatment === 'mask' ? '마스킹' : '합성' }}</span></span>
</template>
