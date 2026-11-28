// 백엔드 backend/src/modules/m08-practice/validation.service.ts 와 같은 규칙 (칸 이동 시 검증용 사본). 제출 시 서버가 같은 규칙으로 다시 검증한다.
export interface Rule { required?: boolean; numeric?: boolean; min?: number; max?: number; pattern?: string; date?: boolean; maxLength?: number; options?: string[] }
export interface FieldDef { field_key: string; label: string; field_type: string; rule: string | null; error_code: string | null }
export interface Violation { field_key: string; label: string; error_code: string }

export function parseRule(r: string | null): Rule { try { return r ? JSON.parse(r) : {} } catch { return {} } }

export function validateField(f: FieldDef, raw: string | undefined): string | null {
  if (f.field_type === 'readonly') return null
  const rule = parseRule(f.rule)
  const v = String(raw ?? '').trim()
  if (!v) return rule.required ? 'E_REQUIRED' : null
  const num = v.replace(/,/g, '')
  if ((rule.numeric || f.field_type === 'number') && !/^-?\d+(\.\d+)?$/.test(num)) return 'E_NUMERIC'
  if ((rule.date || f.field_type === 'date') && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'E_DATE_FMT'
  if (rule.min != null && Number(num) < rule.min) return f.error_code ?? 'E_RANGE'
  if (rule.max != null && Number(num) > rule.max) return f.error_code ?? 'E_RANGE'
  if (rule.maxLength != null && v.length > rule.maxLength) return 'E_RANGE'
  if (rule.options && !rule.options.includes(v)) return f.error_code ?? 'E_FORMAT'
  if (rule.pattern && !new RegExp(rule.pattern).test(v)) return f.error_code ?? 'E_FORMAT'
  return null
}

export function validateAll(fields: FieldDef[], values: Record<string, string>): Violation[] {
  const out: Violation[] = []
  for (const f of fields) {
    const code = validateField(f, values[f.field_key])
    if (code) out.push({ field_key: f.field_key, label: f.label, error_code: code })
  }
  return out
}
