// T124: 화면 전체에서 토스트·강제 승인·면책 문구·재실습 남은 횟수·KPI 차트가 없는지 검색한다 (ui-routes.md 공통 규칙)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = new URL('../../src/', import.meta.url).pathname
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(vue|ts)$/.test(f) ? [p] : [] })
// 설명 주석은 규칙을 적어 두므로 검색에서 뺀다
const strip = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
const files = walk(SRC).map((f) => ({ f: f.slice(SRC.length), s: strip(readFileSync(f, 'utf8')) }))
const RULES: [string, RegExp][] = [
  ['토스트', /toast|토스트|snackbar/i],
  // '…권한은 없습니다' 처럼 없음을 알리는 문장은 허용하고, 행위(버튼·문구)로 쓰인 경우만 잡는다
  ['강제 승인·해제', /강제\s*(승인|게시|수료|해제)(?![^<]*없)|force[-_ ]?(approve|publish|clear)/i],
  ['면책 문구', /면책|참고용으로만|AI가 틀릴 수/],
  ['재실습 남은 횟수', /남은\s*(횟수|기회)|remaining(Attempts|Retries)/i],
  ['KPI 차트', /chart\.js|echarts|apexcharts|recharts|<canvas/i]
]
describe('금지 UI 요소 없음', () => {
  it('검사 대상 파일이 있다', () => expect(files.length).toBeGreaterThan(20))
  it.each(RULES)('%s', (_n, re) => expect(files.filter((x) => re.test(x.s)).map((x) => x.f)).toEqual([]))
})
