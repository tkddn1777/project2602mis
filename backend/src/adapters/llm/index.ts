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
export interface AnalyzeResult { citations: number[]; isCorrect: boolean; guide: string | null; nextAction: string }
export interface NarrativePayload { constraint: string; criteria: string; maxScore: number; answer: string; clauses: ClauseRef[] }
export interface NarrativeResult { score: number; reason: string; clauseId: number }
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
    if (p.question) {
      return { citations: linked.slice(0, 1), isCorrect: true, guide: null,
        nextAction: first ? `질문하신 내용은 ${first.code} 조문이 근거입니다: "${first.body.slice(0, 60)}…" 조문 원문을 열어 확인하세요.` : '연결 조문을 확인하세요.' }
    }
    return correct
      ? { citations: linked, isCorrect: true, guide: null, nextAction: `${first?.code ?? '연결 조문'} 기준에 맞게 처리했습니다. 다음 단계로 진행하세요.` }
      : { citations: linked, isCorrect: false,
          guide: `제출 내용이 ${first?.code ?? '연결 조문'}의 기준과 다릅니다. 조문의 계산·처리 기준을 다시 확인해 입력하세요.`,
          nextAction: '조문 원문을 확인한 뒤 같은 단계를 다시 제출하거나 다음 단계로 진행하세요.' }
  },
  async evaluateNarrative(p, { mode = 'match', oracle }) {
    await sleep(mode === 'delay' ? config.llmTimeoutSec * 1000 + 500 : fast() ? 0 : 200 + Math.random() * 600)
    if (mode === 'fail' || mode === 'mismatch') throw new Error('test llm narrative failure')
    const want = tokens(oracle?.modelAnswer ?? '')
    const got = new Set(tokens(p.answer))
    const ratio = want.length ? want.filter((t) => got.has(t)).length / want.length : 0.5
    const score = Math.max(0, Math.min(p.maxScore, Math.round(p.maxScore * Math.min(1, 0.4 + ratio))))
    const c = p.clauses[0]!
    return { score, clauseId: c.id, reason: score === p.maxScore ? '평가 기준을 모두 충족함' : `평가 기준 중 일부가 답안에 없음 (${c.code} 기준)` }
  }
}

export function llmAdapter(): LlmAdapter | null {
  if (config.testLlm && config.llmProvider === 'test-llm') return testLlm
  return null // 실제 공급원: 보안성 검토 통과·연동 정보 확보 전까지 없음
}
