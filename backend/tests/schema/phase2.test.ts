// 2차 스키마 시험 V2-01~03 (T011). V2-04(득점률 일치)는 snapshot.ts Q5, V2-05(시험 실습 집계 제외)는 계약 시험 phase2_testmode 가 맡는다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Pool } from 'mysql2/promise'
import { freshDb, ins, rejects } from './harness.js'

let p: Pool
const ids: Record<string, number> = {}
async function draftVersion(no: number) {
  const vid = await ins(p, 'scenario_version', { scenario_id: ids.scn, version_no: no, created_by: ids.user })
  const vt = await ins(p, 'version_task', { version_id: vid, candidate_id: ids.cand })
  await ins(p, 'clone_screen', { version_id: vid, screen_key: 'S', program_name: 'p', title: 't' })
  await p.query("INSERT INTO clone_field (version_id, screen_key, field_key, label, field_type) VALUES (?, 'S', 'work_days', '근무 일수', 'number')", [vid])
  const mid = await ins(p, 'scenario_mission', { version_id: vid, mission_no: 1 })
  const branch = await ins(p, 'scenario_step', { mission_id: mid, step_no: 1, version_task_id: vt, step_type: 'branch' })
  const form = await ins(p, 'scenario_step', { mission_id: mid, step_no: 2, version_task_id: vt, step_type: 'form', clone_screen_key: 'S' })
  const narr = await ins(p, 'scenario_step', { mission_id: mid, step_no: 3, version_task_id: vt, step_type: 'narrative' })
  for (const s of [branch, form, narr]) await p.query('INSERT INTO step_clause_link (step_id, clause_id) VALUES (?,?)', [s, ids.clause])
  return { vid, mid, branch, form, narr }
}
const publish = (vid: number) => p.query("UPDATE scenario_version SET status='published', published_by=?, published_at=NOW() WHERE version_id=?", [ids.user, vid])

beforeAll(async () => {
  p = await freshDb()
  ids.user = await ins(p, 'app_user', { sso_subject: 's1', sso_login_id: 'u1', display_name: '시험' })
  ids.scn = await ins(p, 'scenario', { code: 'T-1', title: '시험', job_family: 'payroll' })
  ids.cand = await ins(p, 'task_candidate', { job_family: 'payroll', task_name: '일할 계산' })
  const doc = await ins(p, 'sop_document', { title: '시험 규정' })
  ids.clause = await ins(p, 'sop_clause', { doc_id: doc, clause_code: 'PAY-3.1', body: '일할 계산' })
  const doc2 = await ins(p, 'sop_document', { title: '다른 규정' })
  ids.other = await ins(p, 'sop_clause', { doc_id: doc2, clause_code: 'ACC-1.1', body: '다른 조문' })
}, 120000)
afterAll(async () => { await p?.end() })

describe('V2-02 해설·기준 요약은 연결 조문 번호 필수 (FR-227, P2-R3)', () => {
  it('조문 번호 없는 선택지 해설·칸 해설·기준 요약을 거부하고, 있으면 받는다', async () => {
    const v = await draftVersion(1)
    await rejects(p, 'INSERT INTO step_choice (step_id, label, is_terminal, explanation_text) VALUES (?,?,1,?)', [v.branch, 'A', '입사일이 월 중간이라 일할 계산 대상'], /cite a linked clause/)
    await rejects(p, 'INSERT INTO step_choice (step_id, label, is_terminal, explanation_text) VALUES (?,?,1,?)', [v.branch, 'A', 'ACC-1.1 에 따라'], /cite a linked clause/)
    await p.query('INSERT INTO step_choice (step_id, label, is_terminal, explanation_text) VALUES (?,?,1,?)', [v.branch, 'A', '입사일이 월 중간(11-10)이라 PAY-3.1에 따라 일할 계산 대상'])
    await rejects(p, 'INSERT INTO step_field_explanation (step_id, field_key, explanation_text) VALUES (?,?,?)', [v.form, 'work_days', '입사일 포함'], /cite a linked clause/)
    await rejects(p, 'INSERT INTO step_field_explanation (step_id, field_key, explanation_text) VALUES (?,?,?)', [v.form, 'nope', 'PAY-3.1'], /field of the step clone screen/)
    await p.query('INSERT INTO step_field_explanation (step_id, field_key, explanation_text) VALUES (?,?,?)', [v.form, 'work_days', 'PAY-3.1: 입사일 포함 근무 일수'])
    await rejects(p, 'UPDATE scenario_step SET criterion_summary=? WHERE step_id=?', ['월 중 입사자는 일할 계산', v.branch], /cite a linked clause/)
    await p.query('UPDATE scenario_step SET criterion_summary=? WHERE step_id=?', ['PAY-3.1: 월 중 입사자는 일할 계산', v.branch])
    await rejects(p, "INSERT INTO scenario_step (mission_id, step_no, version_task_id, step_type, criterion_summary) SELECT mission_id, 9, version_task_id, 'branch', 'PAY-3.1' FROM scenario_step WHERE step_id=?", [v.branch], /after clause links/)
  })
  it('게시 직전 조문 연결이 빠진 해설이 있으면 게시를 거부한다 (EXPL_UNLINKED)', async () => {
    const v = await draftVersion(2)
    await p.query('INSERT INTO step_choice (step_id, label, is_terminal, explanation_text) VALUES (?,?,1,?)', [v.branch, 'A', 'PAY-3.1 기준'])
    await p.query('INSERT INTO step_clause_link (step_id, clause_id) VALUES (?,?)', [v.branch, ids.other])
    await p.query('DELETE FROM step_clause_link WHERE step_id=? AND clause_id=?', [v.branch, ids.clause])
    await rejects(p, "UPDATE scenario_version SET status='published', published_by=?, published_at=NOW() WHERE version_id=?", [ids.user, v.vid], /EXPL_UNLINKED/)
  })
})

describe('V2-03 평가 기준 항목 (FR-266·267)', () => {
  it('서술 단계에만 항목을 넣을 수 있다', async () => {
    const v = await draftVersion(3)
    await rejects(p, 'INSERT INTO rubric_criterion (step_id, item_no, label) VALUES (?,?,?)', [v.branch, 1, 'x'], /narrative steps only/)
    await p.query('INSERT INTO rubric_criterion (step_id, item_no, label) VALUES (?,?,?)', [v.narr, 1, '초과분 5만 원 과세 합산 근거 조문'])
  })
})

describe('V2-01 게시 판 불변 (FR-253, RG-08)', () => {
  it('게시된 판의 2차 필드와 새 테이블 행을 바꿀 수 없다', async () => {
    const v = await draftVersion(4)
    await p.query('INSERT INTO step_choice (step_id, label, is_terminal) VALUES (?,?,1)', [v.branch, 'A'])
    await p.query('INSERT INTO step_recall_field (step_id, sort_no, dataset_field_name, label) VALUES (?,?,?,?)', [v.form, 1, 'join_date', '입사일'])
    await p.query('INSERT INTO rubric_criterion (step_id, item_no, label) VALUES (?,?,?)', [v.narr, 1, '항목'])
    await p.query('UPDATE scenario_mission SET target_record_no=3 WHERE mission_id=?', [v.mid])
    await publish(v.vid)
    await rejects(p, 'UPDATE scenario_mission SET target_record_no=1 WHERE mission_id=?', [v.mid], /immutable/)
    await rejects(p, 'UPDATE scenario_step SET criterion_summary=? WHERE step_id=?', ['PAY-3.1', v.branch], /immutable/)
    await rejects(p, 'UPDATE step_choice SET explanation_text=? WHERE step_id=?', ['PAY-3.1', v.branch], /immutable/)
    await rejects(p, 'INSERT INTO step_recall_field (step_id, sort_no, dataset_field_name, label) VALUES (?,?,?,?)', [v.form, 2, 'emp_no', '사번'], /immutable/)
    await rejects(p, 'DELETE FROM step_recall_field WHERE step_id=?', [v.form], /immutable/)
    await rejects(p, 'INSERT INTO rubric_criterion (step_id, item_no, label) VALUES (?,?,?)', [v.narr, 2, 'x'], /immutable/)
    await rejects(p, 'DELETE FROM rubric_criterion WHERE step_id=?', [v.narr], /immutable/)
    await rejects(p, 'INSERT INTO step_field_explanation (step_id, field_key, explanation_text) VALUES (?,?,?)', [v.form, 'work_days', 'PAY-3.1'], /immutable/)
    const [r] = await p.query('SELECT target_record_no FROM scenario_mission WHERE mission_id=?', [v.mid])
    expect((r as { target_record_no: number }[])[0]!.target_record_no).toBe(3)
  })
})
