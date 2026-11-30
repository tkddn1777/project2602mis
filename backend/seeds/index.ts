// 합성 시드 데이터 (T038, T058, T070). 전부 시험용·가상 값이며 실제 개인정보·실거래가를 담지 않는다 (원칙 III·IV, R13).
// 1단계: 기준 자료(사용자·초기 역할, SOP 조문, 후보 업무, 오류 원문)는 SQL 로 넣는다 (외부 반입 대상이라 API 가 없음).
// 2단계: 나머지는 모두 실제 API 로 만든다. 저작·게시, 비식별 탑재, 실습·피드백·채점, 이의·전문가 확정, 편성·배정, 수료 판정·발급까지
//        게이트와 트리거를 그대로 통과한 데이터만 남는다.
// 사용: npm run seed            (비어 있을 때만)
//       npm run seed -- --reset (전체 초기화 후 다시 넣음. gate_def·completion_criteria·schema_migration 은 유지)
process.env.TEST_LLM_FAST = '1'
// 신입사원 실습 시드가 불일치·장애 사례를 만들 수 있게 이 프로세스에서만 응답 모드 지정을 허용한다 (2차 FR-212 는 서버에서 그대로 적용)
process.env.SEED_ALLOW_LLM_MODE = '1'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { db, pool } from '../src/platform/db.js'
import { PHASE2_TARGET_RECORD, phase2Pay001, SEED_SCENARIOS, type SeedScenario, type SeedStep } from './scenarios.js'

type Agent = ReturnType<typeof request.agent>
const app = createApp()
const RESET_TABLES = ['app_session', 'scenario_edit_log', 'llm_transmission', 'expert_resolution', 'certificate_issue', 'judgment_unmet_item', 'completion_judgment', 'work_request', 'gate_event', 'appeal', 'grading_line', 'mission_grading', 'sandbox_error', 'feedback_citation', 'feedback_turn', 'validation_error', 'step_input_value', 'step_attempt', 'practice_run', 'session_assignment', 'training_session', 'curriculum_item', 'curriculum', 'clone_field', 'clone_screen', 'clone_error_message', 'exception_case', 'step_clause_link', 'step_choice', 'scenario_step', 'scenario_mission', 'version_task', 'task_candidate', 'scenario_version', 'scenario', 'sop_clause', 'sop_document', 'loaded_dataset', 'infosec_review', 'llm_provider_review', 'residual_check', 'masked_value', 'transform_run', 'intake_field', 'intake_source', 'intake_batch', 'holiday', 'expert_job', 'user_role_audit', 'user_role', 'auth_attempt', 'app_user']

let calls = 0
async function call(a: Agent, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: unknown, expect: number | number[] = [200, 201, 204]) {
  calls++
  const r = await a[method]('/api/v1' + path).send(body as object)
  const ok = Array.isArray(expect) ? expect.includes(r.status) : r.status === expect
  if (!ok) throw new Error(`${method.toUpperCase()} ${path} → ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`)
  return r.body
}
const uid: Record<string, number> = {}
const agents: Record<string, Agent> = {}
async function as(key: string, role?: string): Promise<Agent> {
  const k = `${key}:${role ?? ''}`
  if (agents[k]) return agents[k]
  const a = request.agent(app)
  await call(a, 'post', '/auth/test-login', { userId: uid[key], role })
  return (agents[k] = a)
}
const ins = async (table: string, o: Record<string, unknown>) => {
  const k = Object.keys(o)
  return (await db.exec(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, k.map((x) => o[x]))).insertId
}

// ── 1단계: 기준 자료 ───────────────────────────────────────────
interface U { key: string; name: string; job?: string; roles: string[]; expertJobs?: string[] }
const people: U[] = [
  { key: 'admin01', name: '한지원', roles: ['admin'] }, { key: 'admin02', name: '배수빈', roles: ['admin'] },
  { key: 'it01', name: '윤서연', roles: ['it'] }, { key: 'it02', name: '장도현', roles: ['it'] },
  { key: 'sec01', name: '오하늘', roles: ['security'] }, { key: 'sec02', name: '신재민', roles: ['security'] },
  { key: 'hr01', name: '김민지', roles: ['hr'] }, { key: 'hr02', name: '이정훈', roles: ['hr'] }, { key: 'hr03', name: '고은비', roles: ['hr', 'admin'] },
  { key: 'exp_pay1', name: '박선영', roles: ['expert'], expertJobs: ['payroll'] }, { key: 'exp_pay2', name: '류승호', roles: ['expert'], expertJobs: ['payroll'] },
  { key: 'exp_acc', name: '최태준', roles: ['expert'], expertJobs: ['accounting'] }, { key: 'exp_sal', name: '정유진', roles: ['expert'], expertJobs: ['sales'] },
  { key: 'exp_multi', name: '강현우', roles: ['expert'], expertJobs: ['payroll'] },
  { key: 'dual01', name: '문가영', job: 'accounting', roles: ['trainee'] }
]
const TRAINEES = ['서민준', '이하은', '김도윤', '박서윤', '최지호', '정수아', '강예준', '조은서', '윤시우', '임채원', '한지안', '송유찬',
  '오지율', '서하린', '권태윤', '황보민', '안서진', '유다온', '전하람', '홍지성', '남궁린', '문채은', '양시원', '구본아']
TRAINEES.forEach((name, i) => people.push({ key: `trn${String(i + 1).padStart(2, '0')}`, name, job: ['payroll', 'accounting', 'sales'][Math.floor(i / 8)], roles: ['trainee'] }))

const SOP: Record<string, [string, [string, string][]]> = {
  payroll: ['급여 업무 규정 (시험용)', [
    ['PAY-3.1', '신규 입사자의 급여는 입사일을 기준으로 해당 월의 일할 계산으로 지급한다. 일할 금액은 월 급여를 해당 월의 달력상 일수로 나눈 값에 근무 일수(입사일 포함)를 곱해 산정한다.'],
    ['PAY-3.2', '일할 계산 결과의 원 미만 금액은 절사한다. 절사로 생긴 차액은 다음 달에 정산하지 않는다.'],
    ['PAY-4.1', '식대와 차량유지비는 각각 월 20만 원 한도 내에서 비과세로 처리한다. 한도를 초과하는 금액은 과세 소득에 합산한다.'],
    ['PAY-4.3', '국민연금 근로자 부담분은 기준소득월액의 4.5%로 하며, 원 단위 미만은 절사한다.'],
    ['PAY-5.2', '퇴직금은 퇴직일 이전 3개월간의 평균임금을 기준으로 산정하고, 퇴직일로부터 14일 이내에 지급한다.'],
    ['PAY-6.1', '연말정산 공제 증빙은 1월 15일까지 제출받으며, 미제출 항목은 공제에서 제외한다.']]],
  accounting: ['회계 업무 규정 (시험용)', [
    ['ACC-2.1', '매입 세금계산서를 수령하면 공급가액과 부가세를 구분해 전표에 입력한다. 부가세 대급금은 공급가액의 10%로 기록한다.'],
    ['ACC-2.4', '증빙이 없는 지출은 전표 승인 전에 증빙 보완을 요청하고, 보완되지 않으면 가지급금으로 처리한다.'],
    ['ACC-3.2', '소모품 구입은 소모품비 계정으로, 비품(단가 100만 원 이상)은 비품 계정으로 처리한다.'],
    ['ACC-6.1', '월 마감은 익월 5영업일 이내에 완료한다. 마감 전에는 미결 전표를 모두 검토해야 한다.'],
    ['ACC-6.2', '마감 후 전표 수정은 회계팀장의 승인을 받아야 하며, 수정 사유를 전표 비고에 기록한다.'],
    ['ACC-7.3', '감가상각은 취득 다음 달부터 정액법으로 계상한다.']]],
  sales: ['영업 업무 규정 (시험용)', [
    ['SAL-1.2', '견적서는 고객 요청일로부터 2영업일 이내에 발송하고, 유효 기간은 발행일로부터 30일로 한다.'],
    ['SAL-3.1', '계약 조건(단가, 수량, 납기)이 변경되면 변경 사유와 승인자를 기록하고 변경 계약서를 다시 체결한다.'],
    ['SAL-3.4', '단가 변경률이 10%를 초과하면 영업팀장 승인 후 처리한다. 10% 이하는 담당자 전결로 한다.'],
    ['SAL-4.2', '반품은 납품일로부터 7일 이내 요청분만 받으며, 반품 승인 번호를 발급한다.'],
    ['SAL-5.1', '세금계산서는 재화나 용역을 공급한 날이 속하는 달의 다음 달 10일까지 발행한다.'],
    ['SAL-5.3', '발행 기한을 넘긴 세금계산서는 가산세 대상이므로 즉시 회계팀에 통보한다.']]]
}
const CANDIDATES: Record<string, string[]> = {
  payroll: ['일할 계산', '비과세 처리', '4대보험 정산', '퇴직금 정산', '연말정산', '수당 지급'],
  accounting: ['매입 세금계산서 전표', '증빙 보완 요청', '월 마감', '감가상각', '계정 분류'],
  sales: ['견적 작성', '계약 조건 변경', '세금계산서 발행', '수주 등록', '반품 처리']
}
const ERRORS: [string, string][] = [
  ['E_REQUIRED', '필수 입력 항목입니다.'], ['E_NUMERIC', '숫자만 입력할 수 있습니다.'], ['E_RANGE', '허용 범위를 벗어난 값입니다.'],
  ['E_DATE_FMT', '날짜 형식(YYYY-MM-DD)이 올바르지 않습니다.'], ['E_FORMAT', '입력 형식이 올바르지 않습니다.'],
  ['E_PAY_DAYS', '[PAY-1203] 근무 일수는 1~31 사이여야 합니다.'], ['E_ACC_CODE', '[GL-0042] 등록되지 않은 계정과목입니다.'],
  ['E_SAL_RATE', '[SD-0310] 변경률은 -100~100(%) 사이여야 합니다.']
]

async function bootstrap() {
  for (const p of people) {
    uid[p.key] = await ins('app_user', { sso_subject: `test.${p.key}`, sso_login_id: `${p.key}@test.sasu.local`, display_name: p.name, job_family: p.job ?? null })
    for (const r of p.roles) await ins('user_role', { user_id: uid[p.key], role: r })
    for (const j of p.expertJobs ?? []) await ins('expert_job', { user_id: uid[p.key], job_family: j })
  }
  // 초기 프로비저닝도 이력으로 남긴다 (IT 담당자 본인은 다른 IT 담당자가 부여)
  for (const p of people) for (const r of p.roles) await ins('user_role_audit', { user_id: uid[p.key], role: r, action: 'grant', job_family: r === 'expert' ? (p.expertJobs ?? []).join(',') : null, changed_by: p.key === 'it01' ? uid.it02 : uid.it01 })
  for (const [, [title, cl]] of Object.entries(SOP)) {
    const d = await ins('sop_document', { title })
    for (const [code, body] of cl) await ins('sop_clause', { doc_id: d, clause_code: code, body })
  }
  for (const [job, names] of Object.entries(CANDIDATES)) for (const n of names) await ins('task_candidate', { job_family: job, task_name: n })
  for (const [c, m] of ERRORS) await ins('clone_error_message', { error_code: c, message_text: m })
}

// ── 2단계 도우미 ───────────────────────────────────────────────
const clauseId: Record<string, number> = {}
const candId: Record<string, number> = {}
async function loadRefs() {
  for (const c of await db.rows<{ clause_id: number; clause_code: string }>('SELECT clause_id, clause_code FROM sop_clause')) clauseId[c.clause_code] = c.clause_id
  for (const c of await db.rows<{ candidate_id: number; job_family: string; task_name: string }>('SELECT candidate_id, job_family, task_name FROM task_candidate')) candId[`${c.job_family}:${c.task_name}`] = c.candidate_id
}
function composeBody(s: SeedScenario, revision: number, steps = s.missions, targets: (number | null)[] = []) {
  return {
    revision,
    taskCandidateIds: s.tasks.map((t) => candId[`${s.job}:${t}`]),
    missions: steps.map((m, mi) => ({ missionNo: mi + 1, targetRecordNo: targets[mi] ?? null, steps: m.map((st, si) => ({
      stepNo: si + 1, candidateId: candId[`${s.job}:${st.task}`], type: st.type, situationText: st.situation, cloneScreenKey: st.screen ?? null,
      modelAnswer: st.type === 'form' ? JSON.stringify(st.answer) : String(st.answer ?? ''), rubricCriteria: st.criteria ?? null, rubricMaxScore: st.criteria ? st.max : null,
      clauseIds: st.clauses.map((c) => clauseId[c]),
      choices: (st.choices ?? []).map((label) => ({ label, nextStepNo: si + 2 <= m.length ? si + 2 : null, isTerminal: si + 2 > m.length, explanationText: st.choiceExpl?.[label] ?? null })),
      criterionSummary: st.criterionSummary ?? null,
      fieldExplanations: Object.entries(st.fieldExpl ?? {}).map(([fieldKey, explanationText]) => ({ fieldKey, explanationText })),
      recallFields: (st.recall ?? []).map((r) => ({ datasetFieldName: r.field, label: r.label })),
      rubricItems: (st.rubricItems ?? []).map((label) => ({ label }))
    })) })),
    exceptionCases: (s.exceptions ?? []).map((e) => ({ missionNo: 1, stepNo: e[0], description: e[1] }))
  }
}
const versionOf: Record<string, number> = {}
const scenarioId: Record<string, number> = {}
async function author(s: SeedScenario) {
  const ex = await as(s.author)
  const { scenarioId: sid, versionId } = await call(ex, 'post', '/scenarios', { code: s.code, title: s.title, jobFamily: s.job })
  scenarioId[s.code] = sid
  for (const sc of s.screens) await call(ex, 'put', `/scenario-versions/${versionId}/clone-screens/${sc.key}`, sc.def)
  await call(ex, 'post', `/scenario-versions/${versionId}/compose`, composeBody(s, 0))
  if (s.publish) await call(ex, 'post', `/scenario-versions/${versionId}/approve`, { confirm: true })
  versionOf[`${s.code}:1`] = versionId
  return versionId
}

// ── 실습 흐름 ─────────────────────────────────────────────────
interface Behave { wrongForm?: number[]; wrongBranch?: number[]; g4First?: number[]; partial?: number[]; mismatchAt?: number[]; questionAt?: number[]; endMode?: 'match' | 'fail'; stopAfter?: number; appealStep?: number; confirm?: boolean; retryOf?: number; startFresh?: boolean }
interface RunStep { step_id: number; step_no: number; mission_no: number; step_type: string; choices: { choice_id: number; label: string }[] }
const specByCode = Object.fromEntries(SEED_SCENARIOS.map((s) => [s.code, s]))
const stepSpec = (code: string, version: number, m: number, n: number): SeedStep => {
  const s = specByCode[code]!
  return ((version > 1 && s.v2 ? s.v2 : s.missions)[m - 1]!)[n - 1]!
}
async function practice(trainee: string, code: string, b: Behave = {}) {
  const a = await as(trainee)
  const start = await call(a, 'post', '/runs', { scenarioId: scenarioId[code], startFresh: b.startFresh, retryOf: b.retryOf }, [201])
  const runId = start.runId as number
  let detail = await call(a, 'get', `/runs/${runId}`)
  const vno = detail.run.version_no as number
  let n = 0
  while (detail.progress.currentStepId) {
    n++
    if (b.stopAfter && n > b.stopAfter) return { runId, gradingIds: [] as number[] }
    const steps: RunStep[] = detail.version.missions.flatMap((m: { steps: RunStep[] }) => m.steps)
    const st = steps.find((x) => x.step_id === detail.progress.currentStepId)!
    const spec = stepSpec(code, vno, st.mission_no, st.step_no)
    const body: Record<string, unknown> = { stepId: st.step_id }
    if (b.mismatchAt?.includes(n)) body.llmMode = 'mismatch'
    if (st.step_type === 'branch') {
      const label = b.wrongBranch?.includes(n) ? spec.choices!.find((c) => c !== spec.answer)! : String(spec.answer)
      body.choiceId = st.choices.find((c) => c.label === label)!.choice_id
    } else if (st.step_type === 'form') {
      const vals = { ...(spec.answer as Record<string, string>) }
      if (b.g4First?.includes(n)) {
        const bad = { ...vals, [Object.keys(vals).find((k) => /amount|price|days|salary|rate/.test(k)) ?? Object.keys(vals)[0]!]: '12만원' }
        await call(a, 'post', `/runs/${runId}/attempts`, { ...body, values: bad }, [409]) // G4: 시도와 위반은 보존된다
      }
      if (b.wrongForm?.includes(n)) { // 형식은 맞지만 기준과 다른 값 (검증 통과, 채점 0점)
        const k = Object.keys(vals).find((x) => /amount|price|vat/.test(x)) ?? Object.keys(vals)[0]!
        const v = String(vals[k])
        vals[k] = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(0, 8) + '28' : /^\d+$/.test(v) ? String(Number(v) + 10000) : v + '(오입력)'
      }
      body.values = vals
    } else {
      body.values = { answer: b.partial?.includes(n) ? String(spec.answer).split(' ').slice(0, 3).join(' ') : `${spec.answer}. 근거 조문 ${spec.clauses.join(', ')} 에 따라 처리합니다.` }
    }
    const r = await call(a, 'post', `/runs/${runId}/attempts`, body, [201])
    if (b.questionAt?.includes(n)) await call(a, 'post', '/feedback/compose', { attemptId: r.attemptId, kind: 'question', question: '이 단계에서 확인해야 할 기준 조문은 무엇인가요?' }, [201])
    detail = await call(a, 'get', `/runs/${runId}`)
  }
  const end = await call(a, 'post', `/runs/${runId}/end`, { llmMode: b.endMode ?? 'match' })
  const gradingIds: number[] = end.gradingIds
  if (b.appealStep) {
    const g = await call(a, 'get', `/mission-gradings/${gradingIds[0]}`)
    const step = g.lines.find((l: { step_no: number }) => l.step_no === b.appealStep)
    await call(a, 'post', `/mission-gradings/${gradingIds[0]}/appeal`, { stepId: step.step_id, note: '감점 사유가 연결 조문의 기준과 다르다고 판단합니다. 재검토를 요청합니다.' }, [201])
  }
  if (b.confirm) for (const gid of gradingIds) await call(a, 'post', `/mission-gradings/${gid}/confirm`, {}, [200, 409])
  return { runId, gradingIds }
}

// 2차 시드 판 (T034): PAY-001 의 새 판을 저작 API 로 만들고 게시한다. 기존 판·실습은 건드리지 않는다
async function seedPhase2() {
  const ex = await as('exp_pay1')
  const sid = scenarioId['PAY-001'] ?? await db.num("SELECT scenario_id FROM scenario WHERE code='PAY-001'")
  if (await db.one("SELECT 1 FROM scenario_mission m JOIN scenario_version v ON v.version_id=m.version_id WHERE v.scenario_id=? AND m.target_record_no IS NOT NULL", [sid])) {
    console.log('2차 시드 판이 이미 있습니다'); return
  }
  const nv = await call(ex, 'post', `/scenarios/${sid}/versions`, {})
  const cur = await call(ex, 'get', `/scenario-versions/${nv.versionId}`)
  await call(ex, 'post', `/scenario-versions/${nv.versionId}/compose`, composeBody(specByCode['PAY-001']!, cur.revision, phase2Pay001, [PHASE2_TARGET_RECORD]))
  await call(ex, 'post', `/scenario-versions/${nv.versionId}/approve`, { confirm: true })
  console.log(`2차 시드 판 게시: PAY-001 version_id=${nv.versionId}`)
}

async function main() {
  // 2차 배포용: 기존 데이터를 지우지 않고 2차 시드 판만 넣는다 (T071)
  if (process.argv.includes('--only') && process.argv[process.argv.indexOf('--only') + 1] === 'phase2') {
    for (const p of people) { const id = await db.num('SELECT user_id FROM app_user WHERE sso_subject=?', [`test.${p.key}`]); if (id) uid[p.key] = id }
    await loadRefs()
    await seedPhase2()
    await db.exec('DELETE FROM app_session WHERE user_id=?', [uid.exp_pay1])
    await pool.end(); return
  }
  const reset = process.argv.includes('--reset')
  const existing = await db.num('SELECT COUNT(*) FROM app_user')
  if (existing && !reset) { console.log(`이미 시드가 있습니다(사용자 ${existing}명). 다시 넣으려면 --reset`); await pool.end(); return }
  if (reset) {
    await db.exec('SET FOREIGN_KEY_CHECKS=0')
    for (const t of RESET_TABLES) await db.exec(`TRUNCATE TABLE ${t}`)
    await db.exec('SET FOREIGN_KEY_CHECKS=1')
  }
  const t0 = Date.now()
  await bootstrap()
  await loadRefs()

  // IT: 역할 부여·회수와 직무 지정 (이력), 공휴일
  const it = await as('it01')
  await call(it, 'put', `/users/${uid.dual01}/roles/expert`, { jobFamilies: ['accounting'] })       // 신입사원 + 전문가 다중 역할
  await call(it, 'put', `/users/${uid.exp_multi}/roles/expert`, { jobFamilies: ['payroll', 'accounting'] }) // 직무 변경
  await call(it, 'put', `/users/${uid.admin02}/roles/hr`, {}); await call(it, 'delete', `/users/${uid.admin02}/roles/hr`) // 부여 후 회수
  await call(it, 'put', `/users/${uid.it01}/roles/admin`, {}, 403)                                     // 본인 역할 변경 거부
  const HOL: [string, string][] = [['2026-09-24', '추석 연휴'], ['2026-09-25', '추석'], ['2026-09-26', '추석 연휴'], ['2026-10-03', '개천절'], ['2026-10-05', '개천절 대체공휴일'],
    ['2026-10-09', '한글날'], ['2026-12-25', '성탄절'], ['2027-01-01', '신정'], ['2027-02-06', '설날 연휴'], ['2027-02-07', '설날'], ['2027-02-08', '설날 연휴'], ['2027-03-01', '삼일절']]
  for (const [d, nm] of HOL) await call(it, 'post', '/holidays', { date: d, name: `${nm} (시험용)` })

  // 보안 담당자: AI 공급원 보안성 검토 (이전 미통과 → 통과), 외부 공급원은 미통과
  const sec = await as('sec01')
  await call(sec, 'post', '/llm-provider-reviews', { providerKey: 'test-llm', result: 'fail', docNo: 'SEC-2026-031 (시험용)' })
  await call(sec, 'post', '/llm-provider-reviews', { providerKey: 'external-llm-a', result: 'fail', docNo: 'SEC-2026-038 (시험용)' })
  await call(sec, 'post', '/llm-provider-reviews', { providerKey: 'test-llm', result: 'pass', docNo: 'SEC-2026-044 (시험용)' })

  // 비식별 탑재 (US3): 전량 합성 반입 → 변환 → 잔존 점검 → 보안성 검토 → 승인
  const fields = [{ name: 'employee_name', kind: 'personal' }, { name: 'emp_no', kind: 'general' }, { name: 'join_date', kind: 'date' }, { name: 'monthly_salary', kind: 'amount' },
    { name: 'bank_account', kind: 'account_no' }, { name: 'vendor_name', kind: 'general' }, { name: 'supply_amount', kind: 'amount' }, { name: 'customer_name', kind: 'general' }]
  async function batch(n: number) { const r = await call(it, 'post', '/intake-batches', { mode: 'synthetic_all', fields }); const run = await call(it, 'post', `/intake-batches/${r.batchId}/transform-runs`, { recordCount: n }); return { b: r.batchId as number, run: run.runId as number } }
  const b1 = await batch(15)
  await call(it, 'post', `/transform-runs/${b1.run}/validate`)
  await call(it, 'post', `/intake-batches/${b1.b}/approve`, {}, 409) // G1: 검토 전 승인 차단
  await call(sec, 'post', `/intake-batches/${b1.b}/infosec-reviews`, { result: 'pass', docNo: 'SEC-2026-051 (시험용)' })
  await call(it, 'post', `/intake-batches/${b1.b}/infosec-reviews`, { result: 'pass', docNo: 'X' }, 403) // IT 는 기록 불가
  await call(it, 'post', `/intake-batches/${b1.b}/approve`, {}, 201)
  const b2 = await batch(10) // G0: 변환 값에 전화번호 형식이 남은 사례(가짜 번호)
  await db.exec("UPDATE masked_value SET transformed_value='연락처 010-0000-0000' WHERE run_id=? AND record_no=4 AND field_id=(SELECT MIN(field_id) FROM intake_field WHERE batch_id=?)", [b2.run, b2.b])
  await call(it, 'post', `/transform-runs/${b2.run}/validate`)
  const b3 = await batch(8) // G1: 보안성 검토 미통과 → IT 가 재검토 요청
  await call(it, 'post', `/transform-runs/${b3.run}/validate`)
  await call(sec, 'post', `/intake-batches/${b3.b}/infosec-reviews`, { result: 'fail', docNo: 'SEC-2026-057 (시험용)' })
  const g1 = await db.num("SELECT event_id FROM gate_event WHERE gate_code='G1' AND subject_id=? AND cleared_at IS NULL", [b3.b])
  await call(it, 'post', `/evidence/${g1}/requests`, {}, 201)
  const b4 = await batch(12) // 보안성 검토 대기
  await call(it, 'post', `/transform-runs/${b4.run}/validate`)
  await call(it, 'post', '/intake-batches', { mode: 'synthetic_all', fields: fields.slice(0, 4) }) // 변환 전

  // 저작·게시 (US2)
  for (const s of SEED_SCENARIOS) await author(s)

  // 편성: 급여 3분기 과정은 PAY-001 v1 로 만든 뒤 v2 가 게시되어 '이전 판'이 된다 (H3 사례)
  const hr = await as('hr01'), hr2 = await as('hr02')
  const old = await call(hr, 'post', '/curricula', { name: '급여팀 신입 과정 (2026-3분기)', jobFamily: 'payroll', versionIds: [versionOf['PAY-001:1']] })
  const oldS = await call(hr, 'post', `/curricula/${old.curriculumId}/training-sessions`, { name: '2026-3분기 급여 1기' })
  await call(hr, 'post', `/training-sessions/${oldS.trainingSessionId}/assignments`, { traineeIds: [uid.trn08] })
  await practice('trn08', 'PAY-001', { stopAfter: 2 }) // v1 로 진행 중 → v2 게시 후 '새 판 있음'
  // 새 판(v2): 같은 직무의 다른 전문가가 수정·게시 (수정자 이력)
  const ex2 = await as('exp_pay2')
  const nv = await call(ex2, 'post', `/scenarios/${scenarioId['PAY-001']}/versions`, {})
  const cur = await call(ex2, 'get', `/scenario-versions/${nv.versionId}`)
  await call(ex2, 'post', `/scenario-versions/${nv.versionId}/compose`, composeBody(specByCode['PAY-001']!, cur.revision, specByCode['PAY-001']!.v2))
  await call(ex2, 'post', `/scenario-versions/${nv.versionId}/approve`, { confirm: true })
  versionOf['PAY-001:2'] = nv.versionId

  const C: Record<string, { cid: number; sid: number }> = {}
  for (const [k, name, job, codes, who] of [
    ['pay', '급여팀 신입 온보딩 과정 (2026-4분기)', 'payroll', ['PAY-001', 'PAY-004'], hr],
    ['acc', '회계팀 신입 온보딩 과정 (2026-4분기)', 'accounting', ['ACC-001', 'ACC-002'], hr],
    ['sal', '영업팀 신입 온보딩 과정 (2026-4분기)', 'sales', ['SAL-001', 'SAL-003'], hr2]
  ] as [string, string, string, string[], Agent][]) {
    const opts = await call(who, 'get', '/curricula-options')
    const vids = codes.map((c) => opts.versions.find((v: { code: string }) => v.code === c).version_id)
    const cu = await call(who, 'post', '/curricula', { name, jobFamily: job, versionIds: vids })
    const se = await call(who, 'post', `/curricula/${cu.curriculumId}/training-sessions`, { name: `${name.split(' (')[0]} 4분기 1기` })
    C[k] = { cid: cu.curriculumId, sid: se.trainingSessionId }
  }
  await call(hr, 'post', `/training-sessions/${oldS.trainingSessionId}/assignments`, { traineeIds: [uid.trn07] }, 409) // H3: 이전 판 과정 배정 차단
  const tr = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => uid[`trn${String(from + i).padStart(2, '0')}`]!)
  await call(hr, 'post', `/training-sessions/${C.pay!.sid}/assignments`, { traineeIds: tr(1, 7) })
  await call(hr, 'post', `/training-sessions/${C.acc!.sid}/assignments`, { traineeIds: [...tr(9, 15), uid.dual01] })
  await call(hr2, 'post', `/training-sessions/${C.sal!.sid}/assignments`, { traineeIds: tr(17, 23) })

  // 실습 (US1·US4). 미배정: trn16, trn24
  const R: Record<string, { runId: number; gradingIds: number[] }> = {}
  R.t01a = await practice('trn01', 'PAY-001', { confirm: true }); await practice('trn01', 'PAY-004', { confirm: true, questionAt: [1] })
  await practice('trn02', 'PAY-001', {}); await practice('trn02', 'PAY-004', { g4First: [2] })
  R.t03 = await practice('trn03', 'PAY-001', { wrongForm: [2] }); await practice('trn03', 'PAY-004', {})
  R.t03g6 = await practice('trn03', 'PAY-003', {})                                            // Rubric 없는 미션 → 미채점(G6)
  R.t04 = await practice('trn04', 'PAY-001', { endMode: 'fail' }); await practice('trn04', 'PAY-004', {}) // 서술 평가 보류(G7) — 지연
  R.t05 = await practice('trn05', 'PAY-001', { appealStep: 3 })                                // 이의 검토 대기
  R.t06 = await practice('trn06', 'PAY-001', { endMode: 'fail' }); await practice('trn06', 'PAY-004', {}) // 보류 → 전문가 확정
  await practice('trn07', 'PAY-001', { stopAfter: 1 })                                         // 진행 중(이어하기)
  await practice('trn07', 'PAY-004', { stopAfter: 1 }); await practice('trn07', 'PAY-004', { startFresh: true, g4First: [2] }) // 중단 후 새로 시작
  await practice('trn09', 'ACC-001', { confirm: true }); await practice('trn09', 'ACC-002', { confirm: true })
  await practice('trn10', 'ACC-001', { mismatchAt: [1], questionAt: [2] }); await practice('trn10', 'ACC-002', {}) // G5 인용 불일치
  await practice('trn11', 'ACC-001', { wrongBranch: [2] }); await practice('trn11', 'ACC-002', { wrongForm: [2] })
  await practice('trn12', 'ACC-001', {}); R.t12 = await practice('trn12', 'ACC-002', { endMode: 'fail' })  // 보류 — 지연
  R.t13 = await practice('trn13', 'ACC-001', { appealStep: 2 })                                // 이의 — 지연
  R.t14 = await practice('trn14', 'ACC-001', { wrongForm: [1] }); await practice('trn14', 'ACC-001', { retryOf: R.t14.runId }) // 재실습
  R.dual = await practice('dual01', 'ACC-001', { appealStep: 3 })                              // 다중 역할 사용자의 이의
  await practice('trn17', 'SAL-001', { confirm: true }); await practice('trn17', 'SAL-003', { confirm: true })
  await practice('trn18', 'SAL-001', { questionAt: [1, 3] }); await practice('trn18', 'SAL-003', {})
  await practice('trn19', 'SAL-001', { g4First: [2] }); await practice('trn19', 'SAL-003', { partial: [2] })
  R.t20 = await practice('trn20', 'SAL-001', { endMode: 'fail' })                              // 보류 — 최근
  await practice('trn21', 'SAL-001', { wrongForm: [2] }); await practice('trn21', 'SAL-003', { wrongBranch: [3] })
  await practice('trn22', 'SAL-001', { stopAfter: 2 })
  await practice('trn16', 'ACC-001', {})                                                       // 미배정자의 자율 실습

  // 화면 오류 기록 사례 (FR-050)
  await call(await as('trn07'), 'post', `/runs/${(await db.one<{ run_id: number }>("SELECT run_id FROM practice_run WHERE trainee_id=? AND ended_at IS NULL LIMIT 1", [uid.trn07]))!.run_id}/sandbox-errors`, {})

  // 접수 시각을 과거로 옮겨 지연(3영업일 초과) 사례를 만든다
  const ago = (d: number) => { const x = new Date(Date.now() - d * 86400_000); const p = (n: number) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}` }
  for (const r of [R.t04!, R.t12!, R.t13!]) await db.exec('UPDATE mission_grading SET submitted_at=? WHERE run_id=?', [ago(8), r.runId])
  await db.exec('UPDATE appeal SET filed_at=? WHERE grading_id=?', [ago(7), R.t13!.gradingIds[0]])

  // 전문가 확정 (US7)
  const line = async (gid: number) => (await db.one<{ line_id: number; step_id: number }>("SELECT line_id, step_id FROM grading_line WHERE grading_id=? AND line_status='withheld'", [gid]))!
  const l6 = await line(R.t06!.gradingIds[0]!)
  const c6 = await db.num('SELECT clause_id FROM step_clause_link WHERE step_id=? LIMIT 1', [l6.step_id])
  await call(await as('exp_pay1'), 'post', `/grading-lines/${l6.line_id}/resolution`, { score: 25, clauseId: c6, reason: '비과세 한도와 초과분 과세 합산을 근거 조문과 함께 정확히 설명함' }, [201])
  await call(await as('exp_pay2'), 'post', `/grading-lines/${l6.line_id}/resolution`, { score: 10, clauseId: c6, reason: '동시 확정 시도' }, [409]) // 먼저 확정한 쪽이 유효
  await call(await as('exp_sal'), 'post', `/grading-lines/${l6.line_id}/resolution`, { score: 10, clauseId: c6, reason: '다른 직무' }, [403, 409])
  const apDual = await db.num('SELECT appeal_id FROM appeal WHERE grading_id=?', [R.dual!.gradingIds[0]])
  await call(await as('dual01', 'expert'), 'post', `/appeals/${apDual}/resolution`, { decision: 'keep', reason: '본인 건 확정 시도' }, [403]) // 본인 건 거부
  await call(await as('exp_acc'), 'post', `/appeals/${apDual}/resolution`, { decision: 'keep', reason: '감점 사유가 ACC-6.2 기준과 일치하여 원래 점수를 유지함' }, [201])

  // 관리자: 미채점(G6) 건에 Rubric 등록 요청
  const g6 = await db.num("SELECT event_id FROM gate_event WHERE gate_code='G6' AND subject_id=?", [R.t03g6!.gradingIds[0]])
  await call(await as('admin01'), 'post', `/evidence/${g6}/requests`, {}, [201])

  // 수료 판정·발급 (US6)
  const asg = async (k: string) => db.num('SELECT assignment_id FROM session_assignment WHERE trainee_id=? ORDER BY assignment_id DESC LIMIT 1', [uid[k]])
  for (const k of ['trn01', 'trn02', 'trn03', 'trn06', 'trn09', 'trn10', 'trn11', 'trn14']) await call(hr, 'post', `/assignments/${await asg(k)}/approve`, {}, [201])
  for (const k of ['trn17', 'trn18', 'trn19', 'trn21']) await call(hr2, 'post', `/assignments/${await asg(k)}/approve`, {}, [201])
  await call(hr, 'post', '/certificates/dispatch', { assignmentIds: [await asg('trn01'), await asg('trn02'), await asg('trn09')] }, [201])
  await call(hr2, 'post', '/certificates/dispatch', { assignmentIds: [await asg('trn17'), await asg('trn18')] }, [201])
  await call(hr, 'post', '/certificates/dispatch', { assignmentIds: [await asg('trn06')], testMode: 'noresponse' }, [201]) // G9 재시도 대상
  await call(hr, 'post', '/certificates/dispatch', { assignmentIds: [await asg('trn03')] }, [409])                     // G8: 미충족 발급 차단
  for (const [k, who] of [['trn03', hr], ['trn11', hr], ['trn21', hr2]] as [string, Agent][]) {
    const j = await db.num('SELECT judgment_id FROM v_latest_judgment WHERE assignment_id=?', [await asg(k)])
    const ev = await db.num("SELECT event_id FROM gate_event WHERE gate_code='G8' AND subject_id=? AND cleared_at IS NULL", [j])
    if (ev) await call(who, 'post', `/evidence/${ev}/requests`, {}, [201])
  }
  await practice('trn03', 'PAY-001', { retryOf: R.t03!.runId }) // 추가 실습 후 재판정 대상(판정 후 점수 변경)

  // G3: 인증 실패와 접근 권한 확인 요청 (미식별 사용자)
  const anon = request.agent(app)
  const f = await anon.post('/api/v1/auth/test-login').send({ simulateFailure: true })
  await call(anon, 'post', `/auth-attempts/${f.body.gate.authAttemptId}/access-requests`, {}, [201])
  await call(anon, 'post', `/auth-attempts/${f.body.gate.authAttemptId}/access-requests`, {}, [409])
  await anon.post('/api/v1/auth/test-login').send({ userId: 99999 })

  await seedPhase2()
  await db.exec('DELETE FROM app_session') // 시드용 세션은 남기지 않는다
  const c = (t: string) => db.num(`SELECT COUNT(*) FROM ${t}`)
  console.log(`시드 완료 (${((Date.now() - t0) / 1000).toFixed(1)}초, API 호출 ${calls}회):`, JSON.stringify({
    users: await c('app_user'), roles: await c('user_role'), sopClauses: await c('sop_clause'), scenarioVersions: await c('scenario_version'), cloneFields: await c('clone_field'),
    datasets: await c('loaded_dataset'), curricula: await c('curriculum'), assignments: await c('session_assignment'), runs: await c('practice_run'), attempts: await c('step_attempt'),
    feedbackTurns: await c('feedback_turn'), gradings: await c('mission_grading'), appeals: await c('appeal'), resolutions: await c('expert_resolution'),
    judgments: await c('completion_judgment'), certificates: await c('certificate_issue'), gateEvents: await c('gate_event'), requests: await c('work_request'), llmTransmissions: await c('llm_transmission')
  }))
  await pool.end()
}
main().catch(async (e) => { console.error('시드 실패:', e.message); await pool.end().catch(() => undefined); process.exit(1) })
