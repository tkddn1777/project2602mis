// LLM 어댑터 (R6, T027). 실제 공급원 구현은 보안성 검토 통과와 연동 정보 확보 전까지 두지 않는다.
// 시험용 구현은 일치·불일치·지연·실패 모드를 고를 수 있다. oracle 은 시험용 판정 보조값이며 전송 내용(payload)에 넣지 않는다.
import { config } from '../../platform/config.js'

export type LlmMode = 'match' | 'mismatch' | 'delay' | 'fail'
export interface ClauseRef { id: number; code: string; body: string }
export interface AnalyzePayload {
  constraint: string                 // "연결 조문만 인용할 것" (FR-051)
  stepType: string; situation: string | null
  submission: Record<string, string>
  question?: string
  clauses: ClauseRef[]               // 해당 단계의 연결 조문
  dataset: Record<string, string>[]  // 탑재된 변환 값만
}
// 2차 (P2-R4): 제출 분석은 '조문 기준'(criterion)·'차이'(gap)를, 추가 질문은 판정 없이 답변(answer)만 돌려준다.
// guide 는 1차 하위 호환 별칭(= gap). 질문 응답의 isCorrect 는 없다(서버가 NULL 로 저장, FR-231).
export interface AnalyzeResult { citations: number[]; isCorrect?: boolean; guide?: string | null; criterion?: string | null; gap?: string | null; answer?: string | null; nextAction: string | null }
export interface NarrativePayload { constraint: string; criteria: string; criteriaItems?: { itemNo: number; label: string }[]; maxScore: number; answer: string; clauses: ClauseRef[] }
export interface NarrativeResult { score: number; reason: string; clauseId: number; missingItems?: number[] }
export interface Oracle { correct?: boolean; modelAnswer?: string | null }

export interface LlmAdapter {
  key: string
  analyze(p: AnalyzePayload, o: { mode?: LlmMode; oracle?: Oracle }): Promise<AnalyzeResult>
  evaluateNarrative(p: NarrativePayload, o: { mode?: LlmMode; oracle?: Oracle }): Promise<NarrativeResult>
}

// TEST_LLM_FAST=1 이면 시험용 지연을 없앤다(시드 생성용). 지연 모드는 그대로 허용 시간을 넘긴다
const fast = () => process.env.TEST_LLM_FAST === '1'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const tokens = (s: string) => s.replace(/[^\p{L}\p{N}%]+/gu, ' ').split(' ').filter((t) => t.length >= 2)

// 시험용 AI 문장 도우미: 결정적이며 연결 조문·상황 문장·변환 데이터만 쓴다 (원칙 I·III)
const firstSentence = (b: string) => (b.split(/(?<=[.다])\s/)[0] ?? b).trim()
function situationFacts(sit: string | null): string {
  const d = sit?.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (d && Number(d[3]) > 1) return `입사일이 월 중간(${d[2]}-${d[3]})이라 `
  const won = sit?.match(/([\d,]+)\s*만?\s*원/)
  return won ? `문제의 금액(${won[0]}) 기준으로 ` : ''
}
function testAnswer(p: AnalyzePayload): string {
  const first = p.clauses[0]
  if (!first) return '연결 조문을 확인하세요.'
  const q = p.question ?? ''
  const sentences = p.clauses.flatMap((c) => c.body.split(/(?<=다\.)\s*/).filter(Boolean).map((t) => ({ code: c.code, t: t.trim() })))
  if (/계산|식|공식|얼마/.test(q)) {
    const rule = sentences.find((x) => /나눈|곱해|%|절사|산정/.test(x.t)) ?? { code: first.code, t: firstSentence(first.body) }
    const sit = p.situation ?? ''
    const join = sit.match(/(\d{4})-(\d{2})-(\d{2})/)
    const monthDays = join ? new Date(Number(join[1]), Number(join[2]), 0).getDate() : null
    const salary = sit.match(/월 급여는\s*([\d,]+)원/)?.[1]
    const steps: string[] = []
    if (join && monthDays) {
      const worked = monthDays - Number(join[3]) + 1
      steps.push(`근무 일수 = ${monthDays} − ${Number(join[3])} + 1 = ${worked}일(입사일 포함)`)
      if (salary) {
        const s = Number(salary.replace(/,/g, ''))
        steps.push(`일할 금액 = ${salary} ÷ ${monthDays} × ${worked} = ${Math.floor((s / monthDays) * worked).toLocaleString('ko-KR')}원(원 미만 절사)`)
      }
    }
    return `${rule.code} 기준 계산식: ${rule.t}${steps.length ? ' 이 문제의 값으로 계산하면 ' + steps.join(', ') + '입니다.' : ''}`
  }
  const why = sentences.find((x) => x.code === first.code) ?? { code: first.code, t: firstSentence(first.body) }
  return `${why.code}가 근거입니다. ${why.t}`
}

// 시험용 AI. 응답 시간은 0.2~0.9초(지연 모드는 허용 시간 초과)
export const testLlm: LlmAdapter = {
  key: 'test-llm',
  async analyze(p, { mode = 'match', oracle }) {
    await sleep(mode === 'delay' ? config.llmTimeoutSec * 1000 + 500 : fast() ? 0 : 200 + Math.random() * 700)
    if (mode === 'fail') throw new Error('test llm failure')
    const linked = p.clauses.map((c) => c.id)
    const correct = oracle?.correct ?? true
    const first = p.clauses[0]
    if (mode === 'mismatch') {
      // 연결되지 않은 조문을 인용한 응답(G5 대상)
      return { citations: [Math.max(...linked, 0) + 100000], isCorrect: correct, guide: correct ? null : '다른 규정을 근거로 다시 계산하세요.', nextAction: '다음 단계로 진행하세요.' }
    }
    if (p.question) return { citations: linked.slice(0, 1), answer: testAnswer(p), nextAction: null }
    if (correct) return { citations: linked, isCorrect: true, criterion: null, gap: null, nextAction: '다음 단계로 진행하세요.' }
    const crit = first ? `${first.code}: ${firstSentence(first.body)}` : null
    const gap = first ? `${situationFacts(p.situation)}${first.code}의 기준과 제출 내용이 다릅니다. 이 문제의 값으로 다시 계산해 보세요.` : null
    return { citations: linked, isCorrect: false, criterion: crit, gap, guide: gap, nextAction: '조문 기준을 확인하고 같은 단계를 다시 제출하세요.' }
  },
  async evaluateNarrative(p, { mode = 'match', oracle }) {
    await sleep(mode === 'delay' ? config.llmTimeoutSec * 1000 + 500 : fast() ? 0 : 200 + Math.random() * 600)
    if (mode === 'fail' || mode === 'mismatch') throw new Error('test llm narrative failure')
    const want = tokens(oracle?.modelAnswer ?? '')
    const got = new Set(tokens(p.answer))
    const ratio = want.length ? want.filter((t) => got.has(t)).length / want.length : 0.5
    const score = Math.max(0, Math.min(p.maxScore, Math.round(p.maxScore * Math.min(1, 0.4 + ratio))))
    const c = p.clauses[0]!
    // 항목이 있으면 답안에 핵심 낱말이 없는 항목을 빠진 항목으로 고른다(결정적). 만점이면 빠진 항목 없음
    const items = p.criteriaItems ?? []
    const missing = score === p.maxScore ? [] : items.filter((it) => !tokens(it.label).some((t) => got.has(t))).map((it) => it.itemNo)
    const missingItems = score < p.maxScore && items.length && !missing.length ? [items[items.length - 1]!.itemNo] : missing
    return { score, clauseId: c.id, missingItems, reason: score === p.maxScore ? '평가 기준을 모두 충족함' : `평가 기준 중 일부가 답안에 없음 (${c.code} 기준)` }
  }
}

export function llmAdapter(): LlmAdapter | null {
  if (config.testLlm && config.llmProvider === 'test-llm') return testLlm
  return null // 실제 공급원: 보안성 검토 통과·연동 정보 확보 전까지 없음
}
