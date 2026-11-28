<script setup lang="ts">
// 클론 프레임 (T084, FR-046): clone_screen·clone_field 정의를 그대로 렌더링한다.
// 내부는 실제 업무 프로그램 모양을 흉내 내며 서비스 토큰(브랜드 색·버튼)을 쓰지 않는다. 시뮬레이터 안내와 시각적으로 분리한다.
// 칸 이동(blur) 시 서버와 같은 규칙으로 검증한다.
import { computed } from 'vue'
import { validateField, parseRule, type FieldDef } from './rules'

export interface Screen { screen_key: string; program_name: string; title: string; fields: (FieldDef & { dataset_field_name: string | null })[] }
const props = defineProps<{ screen: Screen | null; values: Record<string, string>; errors: Record<string, string>; dataset?: Record<string, string>; readonly?: boolean; messages: Record<string, string> }>()
const emit = defineEmits<{ input: [key: string, value: string]; blurField: [key: string, code: string | null] }>()
const fields = computed(() => props.screen?.fields ?? [])
function onBlur(f: FieldDef) { emit('blurField', f.field_key, validateField(f, props.values[f.field_key])) }
const opts = (f: FieldDef) => parseRule(f.rule).options ?? []
</script>
<template>
  <section class="clone" aria-label="연습용 업무 프로그램 화면 (클론)">
    <div class="clone-label">연습 화면 · 실제 시스템 아님</div>
    <div v-if="screen" class="win">
      <div class="titlebar"><span>{{ screen.program_name }}</span><span class="dots">_ □ ×</span></div>
      <div class="menubar">파일(F) 편집(E) 조회(V) 도구(T) 도움말(H)</div>
      <div class="screen-title">{{ screen.title }}</div>
      <table class="grid">
        <tbody>
          <tr v-for="f in fields" :key="f.field_key">
            <th><label :for="'cf-' + f.field_key">{{ f.label }}<span v-if="parseRule(f.rule).required" class="req">*</span></label></th>
            <td>
              <input v-if="f.field_type === 'readonly'" :id="'cf-' + f.field_key" class="inp ro" readonly :value="dataset?.[f.dataset_field_name ?? f.field_key] ?? ''" />
              <select v-else-if="f.field_type === 'select'" :id="'cf-' + f.field_key" class="inp" :disabled="readonly" :value="values[f.field_key] ?? ''"
                :aria-invalid="!!errors[f.field_key]" :aria-describedby="errors[f.field_key] ? 'ce-' + f.field_key : undefined"
                @change="emit('input', f.field_key, ($event.target as HTMLSelectElement).value)" @blur="onBlur(f)">
                <option value="">(선택)</option><option v-for="o in opts(f)" :key="o" :value="o">{{ o }}</option>
              </select>
              <input v-else :id="'cf-' + f.field_key" class="inp" :readonly="readonly" :value="values[f.field_key] ?? ''" :placeholder="f.field_type === 'date' ? 'YYYY-MM-DD' : ''"
                :inputmode="f.field_type === 'number' ? 'numeric' : undefined" :aria-invalid="!!errors[f.field_key]" :aria-describedby="errors[f.field_key] ? 'ce-' + f.field_key : undefined"
                @input="emit('input', f.field_key, ($event.target as HTMLInputElement).value)" @blur="onBlur(f)" />
              <div v-if="errors[f.field_key]" :id="'ce-' + f.field_key" class="err" role="alert">{{ messages[errors[f.field_key]!] ?? errors[f.field_key] }}</div>
            </td>
          </tr>
          <tr v-if="!fields.length"><td colspan="2" class="empty">이 화면에는 입력 항목이 없습니다</td></tr>
        </tbody>
      </table>
      <div class="statusbar">준비 · 시험용 클론 · 데이터는 비식별 변환 값</div>
    </div>
    <div v-else class="win"><div class="screen-title">화면 정의가 없습니다</div></div>
  </section>
</template>
<style scoped>
/* 클론 내부는 서비스 토큰을 쓰지 않는다. 경계(frame)와 라벨만 SD_05 클론 토큰을 쓴다 */
.clone{border:3px solid var(--clone-frame);border-radius:4px;position:relative;padding-top:22px;background:#d4d0c8}
.clone-label{position:absolute;top:0;left:0;right:0;height:22px;background:var(--clone-label-bg);color:var(--clone-label-fg);font-size:12px;font-weight:700;display:flex;align-items:center;padding:0 8px}
.win{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;font-size:12.5px;color:#000;background:#ece9d8}
.titlebar{background:linear-gradient(#0a246a,#3a6ea5);color:#fff;font-weight:700;padding:3px 6px;display:flex;justify-content:space-between}
.menubar{background:#ece9d8;border-bottom:1px solid #aca899;padding:2px 6px;color:#222}
.screen-title{padding:6px 8px;font-weight:700;border-bottom:1px solid #aca899;background:#f4f3ee}
.grid{width:100%;border-collapse:collapse;background:#fff}
.grid th{width:38%;background:#e8e6dc;border:1px solid #aca899;text-align:left;padding:4px 6px;font-weight:400}
.grid td{border:1px solid #aca899;padding:3px 6px}
.req{color:#c00;margin-left:2px}
.inp{width:100%;font:inherit;font-size:12.5px;padding:2px 4px;border:1px solid #7f9db9;background:#fff;color:#000;border-radius:0}
.inp.ro{background:#f0f0f0;color:#333}
.inp[aria-invalid="true"]{border:2px solid #c00;background:#fff4f4}
.inp:focus{outline:2px solid #316ac5;outline-offset:0}
.err{color:#c00;font-size:12px;margin-top:2px}
.statusbar{border-top:1px solid #aca899;padding:2px 6px;font-size:11.5px;color:#333;background:#ece9d8}
.empty{padding:10px;text-align:center;color:#555}
</style>
