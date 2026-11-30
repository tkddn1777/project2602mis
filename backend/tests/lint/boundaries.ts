// 모듈 경계 정적 검사 (T025, research R3, SD_04). `npm run lint:boundaries`
// 1) 모듈(m01~m14) 사이 import 그래프에 순환이 없어야 한다.
// 2) 테이블 쓰기 소유는 모듈당 배타적이다. 각 모듈은 '쓰기 소유:' 주석으로 선언한 테이블만 INSERT/UPDATE/DELETE 한다.
//    선언이 두 모듈에 겹치거나, 선언하지 않은 테이블을 쓰면 실패한다.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../src/', import.meta.url))
const MOD_DIR = join(ROOT, 'modules')
// 플랫폼 계층의 쓰기(세션 저장소)는 M01 소유 테이블이지만 미들웨어에서만 쓴다
const PLATFORM_WRITES: Record<string, string[]> = { 'platform/session.ts': ['app_session'] }
// 게이트 기록은 M13 도우미(gate.service.ts)를 거쳐서만 쓴다. 전송 기록은 M14 게이트웨이만 쓴다
const EXTRA_OWNED: Record<string, string[]> = { 'm13-evidence': ['gate_event'], 'm14-llm-gateway': ['llm_transmission'] }

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [] })
const modules = readdirSync(MOD_DIR).filter((m) => /^m\d{2}-/.test(m)).sort()
const errors: string[] = []

// ── 1. import 순환 ──
const graph = new Map<string, Set<string>>()
for (const m of modules) {
  const deps = new Set<string>()
  for (const f of walk(join(MOD_DIR, m))) {
    for (const [, target] of readFileSync(f, 'utf8').matchAll(/from\s+'\.\.\/(m\d{2}-[^/']+)\//g)) if (target !== m) deps.add(target!)
  }
  graph.set(m, deps)
}
const state = new Map<string, 0 | 1 | 2>()
const stack: string[] = []
function dfs(m: string) {
  state.set(m, 1); stack.push(m)
  for (const d of graph.get(m) ?? []) {
    if (state.get(d) === 1) errors.push(`순환 의존: ${[...stack.slice(stack.indexOf(d)), d].join(' → ')}`)
    else if (!state.get(d)) dfs(d)
  }
  stack.pop(); state.set(m, 2)
}
for (const m of modules) if (!state.get(m)) dfs(m)

// ── 2. 쓰기 소유 ──
const owned = new Map<string, Set<string>>()
const ownerOf = new Map<string, string>()
for (const m of modules) {
  const set = new Set<string>(EXTRA_OWNED[m] ?? [])
  for (const f of walk(join(MOD_DIR, m))) {
    for (const [, list] of readFileSync(f, 'utf8').matchAll(/쓰기 소유:\s*([^\n]+)/g)) {
      for (const t of list!.replace(/\([^)]*\)/g, '').split(',').map((x) => x.trim().split(/\s/)[0]!).filter((x) => /^[a-z_]+$/.test(x))) set.add(t)
    }
  }
  owned.set(m, set)
  for (const t of set) {
    if (ownerOf.has(t) && ownerOf.get(t) !== m) errors.push(`쓰기 소유 중복: ${t} (${ownerOf.get(t)}, ${m})`)
    ownerOf.set(t, m)
  }
}
const WRITE = /\b(?:INSERT(?:\s+IGNORE)?\s+INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+`?([a-z_]+)`?/gi
const writesIn = (src: string) => [...src.replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE/gi, '').matchAll(WRITE)].map((x) => x[1]!.toLowerCase()).filter((t) => !['set', 'ignore'].includes(t))
for (const m of modules) {
  for (const f of walk(join(MOD_DIR, m))) {
    for (const t of new Set(writesIn(readFileSync(f, 'utf8')))) {
      if (!owned.get(m)!.has(t)) errors.push(`${relative(ROOT, f)}: ${t} 쓰기 — ${ownerOf.has(t) ? `소유 모듈은 ${ownerOf.get(t)}` : '어느 모듈도 소유를 선언하지 않음'}`)
    }
  }
}
for (const f of walk(join(ROOT, 'platform'))) {
  const rel = relative(ROOT, f)
  for (const t of new Set(writesIn(readFileSync(f, 'utf8')))) if (!(PLATFORM_WRITES[rel] ?? []).includes(t)) errors.push(`${rel}: 플랫폼 계층이 ${t} 를 씀`)
}

// ── 3. 사용자 노출 금지어 (2차 T043, FR-202·283, P2-R12) ──
// 문자열 리터럴 안의 '종단'(내부 용어)을 금지한다. 주석은 검사하지 않는다. 대상: 백엔드 src, 프런트엔드 src
const FE = fileURLToPath(new URL('../../../frontend/src/', import.meta.url))
const walkAny = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walkAny(p) : /\.(ts|vue)$/.test(p) ? [p] : [] })
const stripComments = (src: string) => src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1')
for (const f of [...walkAny(ROOT), ...walkAny(FE)]) {
  const src = stripComments(readFileSync(f, 'utf8'))
  for (const [lit] of src.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g)) if (lit.includes('종단')) errors.push(`${relative(join(ROOT, '..', '..'), f)}: 사용자 노출 문구에 '종단' — "${lit.slice(0, 60)}"`)
}

if (errors.length) { console.error(`모듈 경계 위반 ${errors.length}건\n` + errors.map((e) => '  ✗ ' + e).join('\n')); process.exit(1) }
console.log(`모듈 경계 통과: 모듈 ${modules.length}개, 순환 없음, 소유 테이블 ${ownerOf.size}개`)
