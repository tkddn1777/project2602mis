// 판 내용 읽기 (저작·실습·채점이 함께 쓴다). 읽기는 모듈을 가로질러도 되지만 쓰기는 M06 만 한다.
// 모범 답안은 저작(전문가)과 채점에서만 쓰고 신입사원 응답에는 넣지 않는다 (T088).
import { db } from '../../platform/db.js'

export interface ClauseOut { clause_id: number; clause_code: string; body: string; document: string }
export interface ChoiceOut { choice_id: number; label: string; next_step_id: number | null; next_step_no: number | null; is_terminal: number; explanation_text?: string | null }
export interface StepOut {
  step_id: number; step_no: number; mission_id: number; mission_no: number; step_type: 'branch' | 'form' | 'narrative'
  candidate_id: number; task_name: string; situation_text: string | null; clone_screen_key: string | null
  model_answer?: string | null; rubric_criteria: string | null; rubric_max_score: number | null
  clauses: ClauseOut[]; choices: ChoiceOut[]
  // 2차 저작 필드 (opts.authoring 일 때만. 해설은 정답을 드러낼 수 있어 신입사원 응답에 넣지 않는다, FR-225)
  criterion_summary?: string | null; field_explanations?: { field_key: string; explanation_text: string }[]
  recall_fields?: { sort_no: number; dataset_field_name: string; label: string }[]; rubric_items?: { criterion_id: number; item_no: number; label: string }[]
}
export interface FieldOut { field_key: string; sort_no: number; label: string; field_type: string; rule: string | null; error_code: string | null; dataset_field_name: string | null }
export interface VersionOut {
  version_id: number; scenario_id: number; code: string; title: string; job_family: string; version_no: number
  status: 'draft' | 'published'; display_status: string; revision: number; created_by: string; created_at: string
  published_by: string | null; published_at: string | null; current_version_id: number | null; current_version_no: number | null
  tasks: { version_task_id: number; candidate_id: number; task_name: string }[]
  missions: { mission_id: number; mission_no: number; target_record_no: number | null; steps: StepOut[] }[]
  exception_cases: { case_id: number; step_id: number | null; step_no: number | null; mission_no: number | null; description: string }[]
  clone_screens: { screen_key: string; program_name: string; title: string; fields: FieldOut[] }[]
}

export async function loadVersion(versionId: number, opts: { answers?: boolean; authoring?: boolean } = {}): Promise<VersionOut | null> {
  const v = await db.one<Omit<VersionOut, 'tasks' | 'missions' | 'exception_cases' | 'clone_screens'>>(`
    SELECT v.version_id, v.scenario_id, s.code, s.title, s.job_family, v.version_no, v.status, d.display_status, v.revision,
           cb.display_name_masked AS created_by, v.created_at, pb.display_name_masked AS published_by, v.published_at,
           cv.version_id AS current_version_id, cv.version_no AS current_version_no
    FROM scenario_version v JOIN scenario s ON s.scenario_id=v.scenario_id JOIN v_version_display d ON d.version_id=v.version_id
    JOIN v_user_public cb ON cb.user_id=v.created_by LEFT JOIN v_user_public pb ON pb.user_id=v.published_by
    LEFT JOIN v_current_version cv ON cv.scenario_id=v.scenario_id WHERE v.version_id=?`, [versionId])
  if (!v) return null
  const tasks = await db.rows<VersionOut['tasks'][number]>('SELECT vt.version_task_id, vt.candidate_id, t.task_name FROM version_task vt JOIN task_candidate t ON t.candidate_id=vt.candidate_id WHERE vt.version_id=? ORDER BY vt.version_task_id', [versionId])
  const missions = await db.rows<{ mission_id: number; mission_no: number; target_record_no: number | null }>('SELECT mission_id, mission_no, target_record_no FROM scenario_mission WHERE version_id=? ORDER BY mission_no', [versionId])
  const steps = await db.rows<StepOut>(`SELECT s.step_id, s.step_no, s.mission_id, m.mission_no, s.step_type, vt.candidate_id, t.task_name, s.situation_text, s.clone_screen_key,
      s.model_answer, s.rubric_criteria, s.rubric_max_score, s.criterion_summary
    FROM scenario_step s JOIN scenario_mission m ON m.mission_id=s.mission_id JOIN version_task vt ON vt.version_task_id=s.version_task_id
    JOIN task_candidate t ON t.candidate_id=vt.candidate_id WHERE m.version_id=? ORDER BY m.mission_no, s.step_no`, [versionId])
  const ids = steps.map((s) => s.step_id)
  const clauses = ids.length ? await db.rows<ClauseOut & { step_id: number }>(`SELECT l.step_id, c.clause_id, c.clause_code, c.body, d.title AS document
    FROM step_clause_link l JOIN sop_clause c ON c.clause_id=l.clause_id JOIN sop_document d ON d.doc_id=c.doc_id WHERE l.step_id IN (?) ORDER BY c.clause_code`, [ids]) : []
  const choices = ids.length ? await db.rows<ChoiceOut & { step_id: number }>(`SELECT c.step_id, c.choice_id, c.label, c.next_step_id, n.step_no AS next_step_no, c.is_terminal, c.explanation_text
    FROM step_choice c LEFT JOIN scenario_step n ON n.step_id=c.next_step_id WHERE c.step_id IN (?) ORDER BY c.choice_id`, [ids]) : []
  const fe = opts.authoring && ids.length ? await db.rows<{ step_id: number; field_key: string; explanation_text: string }>('SELECT step_id, field_key, explanation_text FROM step_field_explanation WHERE step_id IN (?) ORDER BY field_key', [ids]) : []
  const rf = opts.authoring && ids.length ? await db.rows<{ step_id: number; sort_no: number; dataset_field_name: string; label: string }>('SELECT step_id, sort_no, dataset_field_name, label FROM step_recall_field WHERE step_id IN (?) ORDER BY sort_no', [ids]) : []
  const rc = opts.authoring && ids.length ? await db.rows<{ step_id: number; criterion_id: number; item_no: number; label: string }>('SELECT step_id, criterion_id, item_no, label FROM rubric_criterion WHERE step_id IN (?) ORDER BY item_no', [ids]) : []
  for (const s of steps) {
    s.clauses = clauses.filter((c) => c.step_id === s.step_id).map(({ step_id: _s, ...c }) => c)
    s.choices = choices.filter((c) => c.step_id === s.step_id).map(({ step_id: _s, ...c }) => (opts.authoring ? c : (({ explanation_text: _e, ...rest }) => rest)(c)))
    if (!opts.answers) delete s.model_answer
    if (opts.authoring) {
      s.field_explanations = fe.filter((x) => x.step_id === s.step_id).map(({ step_id: _s, ...x }) => x)
      s.recall_fields = rf.filter((x) => x.step_id === s.step_id).map(({ step_id: _s, ...x }) => x)
      s.rubric_items = rc.filter((x) => x.step_id === s.step_id).map(({ step_id: _s, ...x }) => x)
    } else delete s.criterion_summary
  }
  const cases = await db.rows<VersionOut['exception_cases'][number]>(`SELECT e.case_id, e.step_id, s.step_no, m.mission_no, e.description FROM exception_case e
    LEFT JOIN scenario_step s ON s.step_id=e.step_id LEFT JOIN scenario_mission m ON m.mission_id=s.mission_id WHERE e.version_id=? ORDER BY e.case_id`, [versionId])
  const screens = await db.rows<{ screen_key: string; program_name: string; title: string }>('SELECT screen_key, program_name, title FROM clone_screen WHERE version_id=? ORDER BY screen_key', [versionId])
  const fields = await db.rows<FieldOut & { screen_key: string }>('SELECT screen_key, field_key, sort_no, label, field_type, rule, error_code, dataset_field_name FROM clone_field WHERE version_id=? ORDER BY screen_key, sort_no', [versionId])
  return {
    ...v, tasks,
    missions: missions.map((m) => ({ ...m, steps: steps.filter((s) => s.mission_id === m.mission_id) })),
    exception_cases: cases,
    clone_screens: screens.map((s) => ({ ...s, fields: fields.filter((f) => f.screen_key === s.screen_key).map(({ screen_key: _k, ...f }) => f) }))
  }
}

// 단계 경로: 분기는 선택지의 다음 단계, 그 밖은 같은 미션의 다음 번호, 미션 끝이면 다음 미션의 첫 단계
export function nextStepId(v: VersionOut, stepId: number, choiceId: number | null): number | null {
  const all = v.missions.flatMap((m) => m.steps)
  const s = all.find((x) => x.step_id === stepId)
  if (!s) return null
  if (s.step_type === 'branch') {
    const c = s.choices.find((x) => x.choice_id === choiceId)
    if (c?.next_step_id) return c.next_step_id
    if (c && !c.is_terminal) return null
  } else {
    const m = v.missions.find((x) => x.mission_id === s.mission_id)!
    const n = m.steps.find((x) => x.step_no > s.step_no)
    if (n) return n.step_id
  }
  const mi = v.missions.findIndex((x) => x.mission_id === s.mission_id)
  return v.missions[mi + 1]?.steps[0]?.step_id ?? null
}
