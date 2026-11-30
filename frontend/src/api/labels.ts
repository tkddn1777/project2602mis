export const ROLE_LABEL: Record<string, string> = { trainee: '신입사원', expert: '현업 전문가', hr: 'HR·교육 담당자', it: 'IT·전산 담당자', security: '보안 담당자', admin: '관리자' }
export const ROLE_ORDER = ['trainee', 'expert', 'hr', 'it', 'security', 'admin']
export const JOB_LABEL: Record<string, string> = { payroll: '급여', accounting: '회계', sales: '영업' }
export const STEP_TYPE: Record<string, string> = { branch: '분기', form: '입력 폼', narrative: '서술' }
export const EVALUATOR: Record<string, string> = { rule: '규칙 채점', llm: 'AI 보조 평가' }
export const INTAKE_MODE: Record<string, string> = { source: '원천 반입', synthetic_all: '전량 합성' }
export const SOURCE_KIND: Record<string, string> = { work_history: '업무 처리 이력', error_log: '에러 로그', faq_log: 'FAQ 로그', synthetic: '합성' }
export const TREATMENT: Record<string, string> = { mask: '마스킹', synthetic: '합성' }
// 상태는 글자 배지로 표시한다. tone 은 SD_05 의 3계열(block·wait·done) + 초안(draft)
export type Tone = 'block' | 'wait' | 'done' | 'draft'
export const STATUS: Record<string, { text: string; tone: Tone }> = {
  published: { text: '게시', tone: 'done' }, draft: { text: '초안', tone: 'draft' }, superseded: { text: '이전 판', tone: 'done' },
  publish_blocked_g2: { text: '게시 차단 G2', tone: 'block' },
  normal: { text: '정상', tone: 'done' }, grading: { text: '채점 중', tone: 'wait' }, ungraded_g6: { text: '미채점 G6', tone: 'block' },
  narrative_withheld_g7: { text: '서술 평가 보류 G7', tone: 'wait' }, appeal_pending: { text: '이의 검토 대기', tone: 'wait' },
  loaded: { text: '탑재 완료', tone: 'done' }, blocked_g0: { text: '점검 차단 G0', tone: 'block' }, held_g1: { text: '탑재 보류 G1', tone: 'block' },
  awaiting_approval: { text: '승인 대기', tone: 'wait' }, transforming: { text: '변환·점검 중', tone: 'wait' },
  met: { text: '충족', tone: 'done' }, unmet: { text: '미충족 G8', tone: 'block' }, not_judged: { text: '미판정', tone: 'draft' },
  issued: { text: '발급 완료', tone: 'done' }, unmet_g8: { text: '미충족 G8', tone: 'block' }, failed_g9: { text: '발급 실패 G9', tone: 'block' },
  met_not_issued: { text: '발급 대기', tone: 'wait' }, not_done: { text: '미이수', tone: 'draft' },
  finish: { text: '종료', tone: 'done' }, aborted: { text: '중단', tone: 'draft' }, retry: { text: '재실습', tone: 'done' }, in_progress: { text: '진행 중', tone: 'wait' },
  scored: { text: '채점됨', tone: 'done' }, withheld: { text: '평가 보류', tone: 'wait' },
  pass: { text: '통과', tone: 'done' }, fail: { text: '미통과', tone: 'block' }, residual: { text: '잔존', tone: 'block' },
  ok: { text: '정상', tone: 'done' }, timeout: { text: '시간 초과', tone: 'wait' }, error: { text: '장애', tone: 'block' },
  grant: { text: '부여', tone: 'done' }, revoke: { text: '회수', tone: 'draft' },
  matched: { text: '조문 일치', tone: 'done' }, mismatch: { text: '인용 불일치 G5', tone: 'block' },
  available: { text: '이용 가능', tone: 'done' }, locked: { text: '로그인 필요', tone: 'wait' }, restricted: { text: '권한 없음', tone: 'draft' }
}
export const fmtDate = (v: unknown) => (v ? String(v).slice(0, 16) : '-')

// 2차 라벨 (FR-214·227·242)
export const VERDICT: Record<string, string> = { correct: '정답', incorrect: '오답·재시도 권장', submitted: '제출함', none: '미제출' }
export const SOURCE_LABEL: Record<string, string> = { expert: '전문가 해설', ai: 'AI 생성' }
export const TEST_MODE_LABEL = '시험 모드'
