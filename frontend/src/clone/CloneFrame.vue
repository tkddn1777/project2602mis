<script setup lang="ts">
// 클론 프레임 (T084, FR-046): clone_screen·clone_field 정의를 그대로 렌더링한다.
// 내부는 실제 업무 프로그램 모양을 흉내 내며 서비스 토큰(브랜드 색·버튼)을 쓰지 않는다. 시뮬레이터 안내와 시각적으로 분리한다.
// 칸 이동(blur) 시 서버와 같은 규칙으로 검증한다.
// 2차 (FR-271~275, R2-7, P2-R10): 오류 줄 자리를 늘 확보해 칸이 밀리지 않게 하고, 숫자 칸은 입력할 때부터 숫자만 받으며, 날짜 칸은 날짜 선택기.
//   검증 규칙·오류 코드·오류 문구 원문과 제출 시 서버 재검증은 그대로다(입력 편의 장치는 재현 대상의 예외).
import { computed, ref } from 'vue'
import { validateField, parseRule, type FieldDef } from './rules'

export interface Screen { screen_key: string; program_name: string; title: string; fields: (FieldDef & { dataset_field_name: string | null })[] }
const props = defineProps<{ screen: Screen | null; values: Record<string, string>; errors: Record<string, string>; dataset?: Record<string, string>; readonly?: boolean; messages: Record<string, string> }>()
const emit = defineEmits<{ input: [key: string, value: string]; blurField: [key: string, code: string | null] }>()
const fields = computed(() => props.screen?.fields ?? [])
function onBlur(f: FieldDef) { emit('blurField', f.field_key, validateField(f, props.values[f.field_key])) }
const filtered = ref<Record<string, boolean>>({})
// 숫자 칸: 숫자 외 글자를 걸러 낸다. 규칙의 min 이 음수면 앞자리 '-', 소수 규칙이 없으므로 '.' 는 받지 않는다
function digitsOnly(f: FieldDef, raw: string): string {
  const allowNeg = (parseRule(f.rule).min ?? 0) < 0
  let v = raw.replace(allowNeg ? /[^\d-]/g : /\D/g, '')
  if (allowNeg) v = v.replace(/(?!^)-/g, '')
  return v
}
function onNumberInput(f: FieldDef, e: Event) {
  const el = e.target as HTMLInputElement
  const clean = digitsOnly(f, el.value)
  filtered.value[f.field_key] = clean !== el.value
  if (clean !== el.value) el.value = clean
  emit('input', f.field_key, clean)
  // 범위 위반은 입력 중에도 바로 알린다 (FR-273). 형식 오류는 칸 이동 때
  const code = clean ? validateField(f, clean) : null
  if (code && code !== 'E_REQUIRED') emit('blurField', f.field_key, code)
  else if (props.errors[f.field_key] && props.errors[f.field_key] !== 'E_REQUIRED') emit('blurField', f.field_key, null)
}
const isNumber = (f: FieldDef) => f.field_type === 'number' || !!parseRule(f.rule).numeric
const isDate = (f: FieldDef) => f.field_type === 'date' || !!parseRule(f.rule).date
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
              <input v-else-if="isDate(f)" :id="'cf-' + f.field_key" type="date" class="inp" :readonly="readonly" :value="values[f.field_key] ?? ''"
                :aria-invalid="!!errors[f.field_key]" :aria-describedby="'ce-' + f.field_key"
                @input="emit('input', f.field_key, ($event.target as HTMLInputElement).value)" @change="onBlur(f)" @blur="onBlur(f)" />
              <input v-else-if="isNumber(f)" :id="'cf-' + f.field_key" class="inp" :readonly="readonly" :value="values[f.field_key] ?? ''" inputmode="numeric" autocomplete="off"
                :aria-invalid="!!errors[f.field_key]" :aria-describedby="'ce-' + f.field_key + ' ch-' + f.field_key"
                @input="onNumberInput(f, $event)" @blur="onBlur(f)" />
              <input v-else :id="'cf-' + f.field_key" class="inp" :readonly="readonly" :value="values[f.field_key] ?? ''"
                :aria-invalid="!!errors[f.field_key]" :aria-describedby="'ce-' + f.field_key"
                @input="emit('input', f.field_key, ($event.target as HTMLInputElement).value)" @blur="onBlur(f)" />
              <!-- 오류 줄은 늘 자리를 차지한다(빈 줄은 aria-hidden). 내용이 있을 때만 alert -->
              <div :id="'ce-' + f.field_key" class="err" :role="errors[f.field_key] ? 'alert' : undefined" :aria-hidden="!errors[f.field_key] && !filtered[f.field_key]">{{ errors[f.field_key] ? (messages[errors[f.field_key]!] ?? errors[f.field_key]) : '' }}</div>
              <div v-if="isNumber(f)" :id="'ch-' + f.field_key" class="hint" aria-live="polite">{{ filtered[f.field_key] ? '숫자만 입력할 수 있습니다' : '' }}</div>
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
.inp[aria-invalid="true"]{border-color:#c00;box-shadow:inset 0 0 0 1px #c00;background:#fff4f4}
.inp:focus{outline:2px solid #316ac5;outline-offset:0}
.err{color:#c00;font-size:12px;margin-top:2px;height:32px;line-height:16px;overflow:hidden}
.hint{color:#444;font-size:11.5px;height:14px;line-height:14px;overflow:hidden}
.grid th,.grid td{vertical-align:top}
.statusbar{border-top:1px solid #aca899;padding:2px 6px;font-size:11.5px;color:#333;background:#ece9d8}
.empty{padding:10px;text-align:center;color:#555}
</style>
