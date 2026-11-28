<script setup lang="ts">
// C2 게이트 차단 블록 (FR-041, FR-042, FR-085): 표준 문구·사유·해제 주체·다음 행동을 보이고 닫을 수 없다.
// 표준 문구는 API 의 GateBlock 에서만 가져온다. 나타나면 포커스를 옮기고 스크린리더에 즉시 알린다.
import { nextTick, onMounted, ref, watch } from 'vue'
import type { GateInfo } from '../api/client'
const props = defineProps<{ gate: GateInfo; wall?: boolean }>()
const el = ref<HTMLElement>()
const focus = () => nextTick(() => { el.value?.focus(); el.value?.scrollIntoView({ block: 'nearest' }) })
onMounted(focus)
watch(() => props.gate, focus)
const TYPE: Record<string, string> = { A: '본인 해소', B: '요청형', C: '재시도·대체', D: '전문가 확정' }
</script>
<template>
  <div ref="el" class="ds-gate flash" :class="{ wall: wall || gate.release_type === 'D' }" role="alert" tabindex="-1" :aria-label="`${gate.gate_code} ${gate.gate_name}`">
    <div class="hd">
      <span class="gid">{{ gate.gate_code }}</span><span class="ttl">{{ gate.gate_name }}</span>
      <span v-if="gate.release_type" class="var">해제 유형 {{ gate.release_type }} · {{ TYPE[gate.release_type] }}</span>
    </div>
    <dl>
      <dt>안내</dt><dd>{{ gate.standard_message }}</dd>
      <template v-if="gate.detail"><dt>사유</dt><dd>{{ gate.detail }}</dd></template>
      <dt>해제 주체</dt><dd>{{ gate.releaser }}</dd>
      <dt>다음 행동</dt><dd>{{ gate.next_action }} <slot /></dd>
    </dl>
  </div>
</template>
