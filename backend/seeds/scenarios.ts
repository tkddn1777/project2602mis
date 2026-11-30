// 시드 시나리오 정의 (시험용 가상 업무). 저작 API(compose·clone-screens·approve)로 그대로 넣는다.
// 수치·조문은 모두 시험용 SOP(seeds/index.ts)를 근거로 하며 실제 사규가 아니다.
export interface SeedStep {
  type: 'branch' | 'form' | 'narrative'; task: string; clauses: string[]; situation: string
  screen?: string; answer: string | Record<string, string>; criteria?: string; max: number; choices?: string[]
  // 2차 저작 필드 (시험용 문구, 연결 조문 번호 포함)
  criterionSummary?: string; choiceExpl?: Record<string, string>; fieldExpl?: Record<string, string>
  recall?: { field: string; label: string }[]; rubricItems?: string[]
}
interface FieldDef { fieldKey: string; label: string; fieldType: string; rule?: Record<string, unknown>; errorCode?: string; datasetFieldName?: string }
export interface SeedScenario {
  code: string; title: string; job: 'payroll' | 'accounting' | 'sales'; author: string; publish: boolean; tasks: string[]
  screens: { key: string; def: { programName: string; title: string; fields: FieldDef[] } }[]
  missions: SeedStep[][]; v2?: SeedStep[][]; exceptions?: [number, string][]
}
const ro = (fieldKey: string, label: string): FieldDef => ({ fieldKey, label, fieldType: 'readonly', datasetFieldName: fieldKey })
const num = (fieldKey: string, label: string, rule: Record<string, unknown> = {}, errorCode?: string): FieldDef => ({ fieldKey, label, fieldType: 'number', rule: { required: true, numeric: true, ...rule }, errorCode })
const date = (fieldKey: string, label: string): FieldDef => ({ fieldKey, label, fieldType: 'date', rule: { required: true, date: true } })
const sel = (fieldKey: string, label: string, options: string[], errorCode?: string): FieldDef => ({ fieldKey, label, fieldType: 'select', rule: { required: true, options }, errorCode })

const payProrate = (salary: string, amount: string): SeedStep[] => [
  { type: 'branch', task: '일할 계산', clauses: ['PAY-3.1'], max: 10, choices: ['일할 계산 적용', '월 전액 지급'], answer: '일할 계산 적용',
    criteria: '월 중 입사자에게 일할 계산을 적용', situation: '2026-11-10에 입사한 신입 직원(가상인물 03)의 11월 급여 처리 방식을 고르세요.' },
  { type: 'form', task: '일할 계산', clauses: ['PAY-3.1', 'PAY-3.2'], max: 30, screen: 'PAY_PRORATE',
    answer: { join_date: '2026-11-10', work_days: '21', prorated_amount: amount },
    criteria: '입사일·근무 일수(입사일 포함)·일할 금액(원 미만 절사)을 모두 정확히 입력',
    situation: `월 급여는 ${salary}원이고 11월은 30일입니다. 급여 계산 화면에 입사일, 근무 일수, 일할 금액을 입력하세요.` },
  { type: 'narrative', task: '비과세 처리', clauses: ['PAY-4.1'], max: 30,
    answer: '식대는 월 20만 원 한도로 비과세 처리하고 초과분 5만 원은 과세 소득에 합산',
    criteria: '비과세 한도(20만 원)와 초과분의 과세 합산을 근거 조문과 함께 설명',
    situation: '이 직원은 식대로 월 25만 원을 받습니다. 식대의 비과세 처리 방법을 설명하세요.' }
]

export const SEED_SCENARIOS: SeedScenario[] = [
  {
    code: 'PAY-001', title: '입사자 급여 일할 계산', job: 'payroll', author: 'exp_pay1', publish: true, tasks: ['일할 계산', '비과세 처리', '수당 지급'],
    screens: [{ key: 'PAY_PRORATE', def: { programName: '급여관리 시스템 (시험용 클론)', title: '급여 계산 > 일할 계산', fields: [
      ro('emp_no', '사번'), ro('employee_name', '성명'), date('join_date', '입사일'),
      num('work_days', '근무 일수', { min: 1, max: 31 }, 'E_PAY_DAYS'), num('prorated_amount', '일할 금액(원)')] } }],
    missions: [payProrate('3,200,000', '2240000')],
    v2: [payProrate('3,000,000', '2100000')],
    exceptions: [[2, '입사일이 공휴일이어도 달력상 일수로 계산한다(PAY-3.1).']]
  },
  {
    code: 'PAY-004', title: '국민연금 근로자 부담분 정산', job: 'payroll', author: 'exp_pay1', publish: true, tasks: ['4대보험 정산', '수당 지급', '일할 계산'],
    screens: [{ key: 'PAY_INS', def: { programName: '급여관리 시스템 (시험용 클론)', title: '4대보험 > 국민연금 공제', fields: [
      ro('employee_name', '성명'), num('base_salary', '기준소득월액(원)', { min: 0 }), num('pension_amount', '근로자 부담액(원)', { min: 0 })] } }],
    missions: [[
      { type: 'branch', task: '4대보험 정산', clauses: ['PAY-4.3'], max: 10, choices: ['국민연금 공제 대상', '공제 제외'], answer: '국민연금 공제 대상',
        criteria: '정규직 신규 입사자의 국민연금 공제 대상 여부 판단', situation: '정규직 신규 입사자의 첫 급여에서 국민연금을 공제해야 하는지 고르세요.' },
      { type: 'form', task: '4대보험 정산', clauses: ['PAY-4.3'], max: 30, screen: 'PAY_INS', answer: { base_salary: '3000000', pension_amount: '135000' },
        criteria: '기준소득월액과 4.5% 근로자 부담액(원 단위 미만 절사)을 정확히 입력', situation: '기준소득월액은 3,000,000원입니다. 국민연금 공제 화면에 값을 입력하세요.' },
      { type: 'narrative', task: '4대보험 정산', clauses: ['PAY-4.3'], max: 20, answer: '기준소득월액의 4.5%를 근로자 부담분으로 공제하고 원 단위 미만은 절사',
        criteria: '부담률과 절사 기준을 근거 조문과 함께 설명', situation: '국민연금 근로자 부담분의 산정 기준을 설명하세요.' }]]
  },
  {
    code: 'PAY-003', title: '연말정산 공제 증빙 확인 (채점 기준 일부 미등록)', job: 'payroll', author: 'exp_pay1', publish: true, tasks: ['연말정산', '수당 지급', '비과세 처리'],
    screens: [{ key: 'PAY_YE', def: { programName: '급여관리 시스템 (시험용 클론)', title: '연말정산 > 증빙 접수', fields: [
      date('submit_date', '증빙 제출일'), num('deduction_items', '공제 항목 수', { min: 0, max: 20 })] } }],
    missions: [[
      { type: 'branch', task: '연말정산', clauses: ['PAY-6.1'], max: 10, choices: ['기한 내 제출분만 공제', '기한 후 제출분도 공제'], answer: '기한 내 제출분만 공제',
        criteria: '제출 기한 기준 공제 처리', situation: '1월 20일에 도착한 의료비 증빙을 어떻게 처리할지 고르세요.' },
      { type: 'form', task: '연말정산', clauses: ['PAY-6.1'], max: 20, screen: 'PAY_YE', answer: { submit_date: '2027-01-14', deduction_items: '3' },
        situation: '1월 14일에 제출된 증빙 3건을 접수 화면에 입력하세요. (이 단계는 Rubric 이 아직 등록되지 않았습니다)' }]]
  },
  {
    code: 'PAY-002', title: '퇴직금 정산 (작성 중 · 조문 미연결)', job: 'payroll', author: 'exp_pay2', publish: false, tasks: ['퇴직금 정산', '수당 지급'],
    screens: [{ key: 'PAY_RETIRE', def: { programName: '급여관리 시스템 (시험용 클론)', title: '퇴직 정산', fields: [num('avg_wage', '1일 평균임금(원)')] } }],
    missions: [[
      { type: 'branch', task: '퇴직금 정산', clauses: ['PAY-5.2'], max: 10, choices: ['14일 이내 지급', '다음 달 급여일 지급'], answer: '14일 이내 지급', criteria: '지급 기한 판단', situation: '퇴직자의 퇴직금 지급 시점을 고르세요.' },
      { type: 'form', task: '퇴직금 정산', clauses: [], max: 20, screen: 'PAY_RETIRE', answer: { avg_wage: '100000' }, criteria: '평균임금 입력', situation: '3개월 평균임금을 입력하세요.' }]]
  },
  {
    code: 'ACC-001', title: '매입 세금계산서 전표 처리', job: 'accounting', author: 'exp_acc', publish: true, tasks: ['매입 세금계산서 전표', '증빙 보완 요청', '계정 분류', '월 마감'],
    screens: [{ key: 'ACC_SLIP', def: { programName: '회계 ERP (시험용 클론)', title: '전표 입력 > 매입', fields: [
      ro('vendor_name', '거래처'), num('supply_amount', '공급가액(원)', { min: 0 }), num('vat_amount', '부가세(원)', { min: 0 }),
      sel('account_code', '계정과목', ['소모품비', '비품', '가지급금', '운반비'], 'E_ACC_CODE')] } }],
    missions: [[
      { type: 'form', task: '매입 세금계산서 전표', clauses: ['ACC-2.1', 'ACC-3.2'], max: 30, screen: 'ACC_SLIP', answer: { supply_amount: '500000', vat_amount: '50000', account_code: '소모품비' },
        criteria: '공급가액·부가세(10%) 구분 입력과 계정과목 분류', situation: '사무용 소모품 구입 세금계산서(공급가액 500,000원)를 받았습니다. 전표를 입력하세요.' },
      { type: 'branch', task: '증빙 보완 요청', clauses: ['ACC-2.4'], max: 10, choices: ['증빙 보완 요청', '즉시 승인'], answer: '증빙 보완 요청',
        criteria: '증빙 없는 지출의 처리 선택', situation: '같은 거래처가 증빙 없이 운송비 30,000원을 추가로 청구했습니다. 처리 방법을 고르세요.' },
      { type: 'narrative', task: '월 마감', clauses: ['ACC-6.2'], max: 20, answer: '마감 후 수정은 회계팀장 승인을 받고 수정 사유를 전표 비고에 기록',
        criteria: '마감 후 수정 승인 절차와 기록 방법을 설명', situation: '월 마감 후 이 전표의 금액을 고쳐야 한다면 어떤 절차를 따라야 하는지 설명하세요.' }]],
    exceptions: [[1, '공급가액이 100만 원 이상인 단일 비품은 비품 계정으로 분류한다(ACC-3.2).']]
  },
  {
    code: 'ACC-002', title: '월 마감 처리 (2개 미션)', job: 'accounting', author: 'exp_acc', publish: true, tasks: ['월 마감', '매입 세금계산서 전표', '감가상각'],
    screens: [{ key: 'ACC_CLOSE', def: { programName: '회계 ERP (시험용 클론)', title: '결산 > 월 마감', fields: [
      date('close_date', '마감 완료일'), sel('approver', '승인자', ['회계팀장', '담당자', '재무이사'])] } }],
    missions: [[
      { type: 'branch', task: '월 마감', clauses: ['ACC-6.1'], max: 10, choices: ['미결 전표 검토 후 마감', '바로 마감'], answer: '미결 전표 검토 후 마감',
        criteria: '마감 전 미결 전표 검토', situation: '11월 마감을 앞두고 미결 전표 4건이 남아 있습니다. 어떻게 하시겠습니까?' },
      { type: 'form', task: '월 마감', clauses: ['ACC-6.1'], max: 20, screen: 'ACC_CLOSE', answer: { close_date: '2026-12-07', approver: '회계팀장' },
        criteria: '익월 5영업일 이내 마감일과 승인자 입력', situation: '11월 마감의 완료 기한(12월 5영업일째)과 승인자를 입력하세요. 12월 1일은 화요일입니다.' }
    ], [
      { type: 'narrative', task: '월 마감', clauses: ['ACC-6.2'], max: 20, answer: '마감 후 수정은 회계팀장 승인을 받고 수정 사유를 전표 비고에 기록',
        criteria: '마감 후 수정 절차를 설명', situation: '마감 후 누락된 전표가 발견되었습니다. 처리 절차를 설명하세요.' },
      { type: 'branch', task: '월 마감', clauses: ['ACC-6.2'], max: 10, choices: ['회계팀장 승인 요청', '담당자가 직접 수정'], answer: '회계팀장 승인 요청',
        criteria: '수정 승인 주체 선택', situation: '수정 전표를 어떻게 처리할지 고르세요.' }]]
  },
  {
    code: 'ACC-003', title: '감가상각 계상 (작성 중)', job: 'accounting', author: 'exp_multi', publish: false, tasks: ['감가상각', '계정 분류'],
    screens: [],
    missions: [[
      { type: 'branch', task: '감가상각', clauses: ['ACC-7.3'], max: 10, choices: ['취득 다음 달부터 상각', '취득 월부터 상각'], answer: '취득 다음 달부터 상각', situation: '11월 20일에 취득한 비품의 상각 시작 시점을 고르세요.' }]]
  },
  {
    code: 'SAL-001', title: '계약 조건 변경 처리', job: 'sales', author: 'exp_sal', publish: true, tasks: ['계약 조건 변경', '수주 등록', '견적 작성'],
    screens: [{ key: 'SAL_CONTRACT', def: { programName: '영업관리 시스템 (시험용 클론)', title: '계약 > 조건 변경', fields: [
      ro('customer_name', '고객사'), num('unit_price', '변경 단가(원)', { min: 0 }), num('change_rate', '변경률(%)', { min: -100, max: 100 }, 'E_SAL_RATE'),
      sel('approver', '승인', ['담당자 전결', '영업팀장'])] } }],
    missions: [[
      { type: 'branch', task: '계약 조건 변경', clauses: ['SAL-3.1'], max: 10, choices: ['변경 계약서 재체결', '구두 합의로 진행'], answer: '변경 계약서 재체결',
        criteria: '계약 조건 변경 시 조치 선택', situation: '고객사가 다음 달부터 단가 인상에 동의했습니다. 어떻게 처리하시겠습니까?' },
      { type: 'form', task: '계약 조건 변경', clauses: ['SAL-3.1', 'SAL-3.4'], max: 30, screen: 'SAL_CONTRACT', answer: { unit_price: '11500', change_rate: '15', approver: '영업팀장' },
        criteria: '변경 단가·변경률과 승인 기준(10% 초과 시 팀장) 입력', situation: '기존 단가 10,000원을 11,500원으로 바꿉니다. 계약 조건 변경 화면에 입력하세요.' },
      { type: 'narrative', task: '계약 조건 변경', clauses: ['SAL-3.4'], max: 20, answer: '단가 변경률 15%로 10%를 초과하므로 영업팀장 승인 후 변경 계약서를 재체결',
        criteria: '승인 기준과 후속 조치를 근거 조문과 함께 설명', situation: '이번 단가 변경에 필요한 승인 절차를 설명하세요.' }]]
  },
  {
    code: 'SAL-003', title: '세금계산서 발행 기한 관리', job: 'sales', author: 'exp_sal', publish: true, tasks: ['세금계산서 발행', '수주 등록', '반품 처리'],
    screens: [{ key: 'SAL_INVOICE', def: { programName: '영업관리 시스템 (시험용 클론)', title: '매출 > 세금계산서 발행', fields: [
      ro('customer_name', '고객사'), date('supply_date', '공급일'), date('issue_due_date', '발행 기한')] } }],
    missions: [[
      { type: 'form', task: '세금계산서 발행', clauses: ['SAL-5.1'], max: 20, screen: 'SAL_INVOICE', answer: { supply_date: '2026-11-20', issue_due_date: '2026-12-10' },
        criteria: '공급일과 다음 달 10일 발행 기한 입력', situation: '11월 20일에 납품을 마쳤습니다. 공급일과 세금계산서 발행 기한을 입력하세요.' },
      { type: 'narrative', task: '세금계산서 발행', clauses: ['SAL-5.3'], max: 20, answer: '발행 기한을 넘기면 가산세 대상이므로 즉시 회계팀에 통보',
        criteria: '기한 경과 시 조치를 설명', situation: '발행 기한을 넘긴 건이 발견되면 어떻게 해야 하는지 설명하세요.' },
      { type: 'branch', task: '세금계산서 발행', clauses: ['SAL-5.3'], max: 10, choices: ['즉시 회계팀 통보', '다음 달에 함께 처리'], answer: '즉시 회계팀 통보',
        criteria: '기한 경과 건 처리 선택', situation: '지난달 공급분 1건의 발행이 누락되었습니다. 처리 방법을 고르세요.' }]]
  },
  {
    code: 'SAL-002', title: '견적서 발송 기한 (게시 대기 초안)', job: 'sales', author: 'exp_sal', publish: false, tasks: ['견적 작성', '수주 등록', '계약 조건 변경'],
    screens: [{ key: 'SAL_QUOTE', def: { programName: '영업관리 시스템 (시험용 클론)', title: '견적 > 견적서 작성', fields: [ro('customer_name', '고객사'), num('valid_days', '유효 기간(일)', { min: 1, max: 90 })] } }],
    missions: [[
      { type: 'branch', task: '견적 작성', clauses: ['SAL-1.2'], max: 10, choices: ['2영업일 이내 발송', '일주일 후 발송'], answer: '2영업일 이내 발송', criteria: '발송 기한 선택', situation: '고객이 월요일에 견적을 요청했습니다. 발송 시점을 고르세요.' },
      { type: 'form', task: '견적 작성', clauses: ['SAL-1.2'], max: 20, screen: 'SAL_QUOTE', answer: { valid_days: '30' }, criteria: '유효 기간 입력', situation: '견적서의 유효 기간을 입력하세요.' }]]
  }
]

// ── 2차 시드 판 (T034): PAY-001 새 판. 대상 레코드 #3, 재표시, 전문가 해설, 서술 평가 기준 항목 ─────
// 해설·기준 요약은 모두 연결 조문 번호를 포함한다(원칙 I). 문구는 시험용이다(원칙 IV).
// 시험용 합성 데이터의 입사일은 문제 상황과 무관한 값이라, 입사일은 문제 문장에 다시 적고 데이터셋에서는 성명·사번만 재표시한다.
export const PHASE2_TARGET_RECORD = 3
export const phase2Pay001: SeedStep[][] = [[
  { type: 'branch', task: '일할 계산', clauses: ['PAY-3.1'], max: 10, choices: ['일할 계산 적용', '월 전액 지급'], answer: '일할 계산 적용',
    criteria: '월 중 입사자에게 일할 계산을 적용',
    situation: '2026-11-10에 입사한 신입 직원(가상인물 03, 레코드 #3)의 11월 급여 처리 방식을 고르세요.',
    criterionSummary: 'PAY-3.1: 월 중간에 입사한 직원의 첫 달 급여는 입사일부터 말일까지 일할 계산해 지급합니다. (시험용)',
    choiceExpl: { '월 전액 지급': '입사일이 월 중간(11-10)이라 PAY-3.1에 따라 일할 계산 대상입니다. 월 전액이 아니라 근무한 날만큼 지급합니다. (시험용)' } },
  { type: 'form', task: '일할 계산', clauses: ['PAY-3.1', 'PAY-3.2'], max: 30, screen: 'PAY_PRORATE',
    answer: { join_date: '2026-11-10', work_days: '21', prorated_amount: '2100000' },
    criteria: '입사일·근무 일수(입사일 포함)·일할 금액(원 미만 절사)을 모두 정확히 입력',
    situation: '가상인물 03(레코드 #3)은 2026-11-10에 입사했습니다. 월 급여는 3,000,000원이고 11월은 30일입니다. 급여 계산 화면에 입사일, 근무 일수, 일할 금액을 입력하세요.',
    criterionSummary: 'PAY-3.1·PAY-3.2: 근무 일수는 입사일을 포함해 세고, 일할 금액은 월 급여 ÷ 달력상 일수 × 근무 일수에서 원 미만을 절사합니다. (시험용)',
    fieldExpl: {
      join_date: 'PAY-3.1: 입사일은 문제의 입사일(2026-11-10)을 그대로 입력합니다. (시험용)',
      work_days: 'PAY-3.1: 근무 일수는 입사일을 포함해 셉니다(11-10부터 11-30까지). (시험용)',
      prorated_amount: 'PAY-3.2: 일할 금액은 3,000,000 ÷ 30 × 근무 일수에서 원 미만을 절사합니다. (시험용)'
    },
    recall: [{ field: 'employee_name', label: '성명' }, { field: 'emp_no', label: '사번' }] },
  { type: 'narrative', task: '비과세 처리', clauses: ['PAY-4.1'], max: 30,
    answer: '식대는 월 20만 원 한도로 비과세 처리하고 초과분 5만 원은 과세 소득에 합산',
    criteria: '비과세 한도(20만 원)와 초과분의 과세 합산을 근거 조문과 함께 설명',
    situation: '가상인물 03은 식대로 월 25만 원을 받습니다. 식대의 비과세 처리 방법을 설명하세요.',
    rubricItems: ['비과세 한도(월 20만 원) 명시', '초과분 5만 원 과세 합산', '근거 조문(PAY-4.1) 제시'] }
]]
