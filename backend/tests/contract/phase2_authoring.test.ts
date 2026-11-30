// T028: 저작 2차 필드 저장·검증, 게시 조건, 게시 판 불변 (R2-2·5·6, FR-227·253·267)
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { api, login, ON_TEST_DB, scenarioIdOf, type Agent } from './p2helpers.js'
import { pool } from '../../src/platform/db.js'

// 저작 화면이 보내는 형태로 판 내용을 만든다
const toBody = (v: any, revision: number) => ({
  revision, taskCandidateIds: v.tasks.map((t: { candidate_id: number }) => t.candidate_id),
  missions: v.missions.map((m: any) => ({ missionNo: m.mission_no, targetRecordNo: m.target_record_no, steps: m.steps.map((s: any) => ({
    stepNo: s.step_no, candidateId: s.candidate_id, type: s.step_type, situationText: s.situation_text, cloneScreenKey: s.clone_screen_key, modelAnswer: s.model_answer,
    rubricCriteria: s.rubric_criteria, rubricMaxScore: s.rubric_max_score, clauseIds: s.clauses.map((c: { clause_id: number }) => c.clause_id),
    choices: s.choices.map((c: any) => ({ label: c.label, nextStepNo: c.next_step_no, isTerminal: !!c.is_terminal, explanationText: c.explanation_text })),
    criterionSummary: s.criterion_summary, fieldExplanations: s.field_explanations.map((f: any) => ({ fieldKey: f.field_key, explanationText: f.explanation_text })),
    recallFields: s.recall_fields.map((f: any) => ({ datasetFieldName: f.dataset_field_name, label: f.label })), rubricItems: s.rubric_items.map((r: any) => ({ label: r.label }))
  })) })),
  exceptionCases: []
})

describe.skipIf(!ON_TEST_DB)('2차 저작', () => {
  let ex: Agent, vid: number, pubId: number, body: Record<string, any>
  beforeAll(async () => {
    ex = await login('exp_pay1')
    const r = await api(ex).post(`/scenarios/${await scenarioIdOf('PAY-001')}/versions`, {})
    vid = r.body.versionId
    // 반복 실행에 대비해 초안을 현재 게시 판 내용으로 되돌린다
    const d = (await api(ex).get(`/scenario-versions/${vid}`)).body
    pubId = d.versions.find((x: { display_status: string }) => x.display_status === 'published').version_id
    const pub = (await api(ex).get(`/scenario-versions/${pubId}`)).body
    const reset = await api(ex).post(`/scenario-versions/${vid}/compose`, toBody(pub, d.revision))
    expect(reset.status).toBe(200)
  })
  afterAll(async () => { await pool.end() })

  it('새 판은 직전 판의 대상 레코드·해설·재표시·평가 기준 항목을 그대로 가져온다', async () => {
    const v = (await api(ex).get(`/scenario-versions/${vid}`)).body
    expect(v.missions[0].target_record_no).toBe(3)
    const s1 = v.missions[0].steps[0], s2 = v.missions[0].steps[1], s3 = v.missions[0].steps[2]
    expect(s1.criterion_summary).toContain('PAY-3.1')
    expect(s1.choices.find((c: { label: string }) => c.label === '월 전액 지급').explanation_text).toContain('PAY-3.1')
    expect(s2.field_explanations.length).toBe(3)
    expect(s2.recall_fields.map((r: { label: string }) => r.label)).toEqual(['성명', '사번'])
    expect(s3.rubric_items.length).toBe(3)
    body = toBody(v, v.revision)
  })
  it('연결 조문 번호가 없는 해설은 400', async () => {
    const b = structuredClone(body)
    b.missions[0].steps[0].choices[1].explanationText = '입사일이 월 중간이라 일할 계산 대상'
    const r = await api(ex).post(`/scenario-versions/${vid}/compose`, b)
    expect(r.status).toBe(400)
    expect(r.body.message).toMatch(/PAY-3\.1/)
  })
  it('서술이 아닌 단계의 평가 기준 항목은 400', async () => {
    const b = structuredClone(body)
    b.missions[0].steps[0].rubricItems = [{ label: 'x' }]
    expect((await api(ex).post(`/scenario-versions/${vid}/compose`, b)).status).toBe(400)
  })
  it('대상 레코드를 비우면 NO_TARGET 경고(게시는 가능), 해설 미등록은 NO_EXPLANATION 안내', async () => {
    const b = structuredClone(body)
    b.missions[0].targetRecordNo = null
    const r = await api(ex).post(`/scenario-versions/${vid}/compose`, b)
    expect(r.status).toBe(200)
    expect(r.body.findings.warnings.map((w: { code: string }) => w.code)).toContain('NO_TARGET')
    expect(r.body.findings.infos.map((w: { code: string }) => w.code)).toContain('NO_EXPLANATION') // 정답 선택지에는 해설이 없다
    expect(r.body.findings.canPublish).toBe(true)
    expect(JSON.stringify(r.body.findings)).not.toContain('종단')
  })
  it('게시된 판에는 저장할 수 없다 (RG-08)', async () => {
    expect((await api(ex).post(`/scenario-versions/${pubId}/compose`, { ...body, revision: 0 })).status).toBe(409)
  })
})
