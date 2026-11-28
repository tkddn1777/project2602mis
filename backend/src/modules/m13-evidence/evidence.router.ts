// M13 증거·요청·역추적·작업 목록 (FR-002, FR-005, FR-043, FR-083, T030~T032, T107).
// 쓰기 소유: gate_event(게이트 도우미 경유), work_request
import { Router } from 'express'
import { db } from '../../platform/db.js'
import { config } from '../../platform/config.js'
import { badRequest, conflict, forbidden, notFound } from '../../platform/errors.js'
import { isOverdue, toHolidaySet } from '../../platform/business-days.js'
import { can } from '../../platform/rbac.js'
import { requireAuth, requirePermission } from '../../platform/session.js'
import { gateInfo, type GateCode } from './gate.service.js'
import { providerApproved } from '../m14-llm-gateway/gateway.service.js'

export const evidence = Router()

evidence.get('/gates', requireAuth, async (_req, res) => {
  const defs = await db.rows<{ gate_code: GateCode }>(`SELECT d.gate_code, d.gate_name, d.process_step, d.release_type, d.standard_message,
      (SELECT COUNT(*) FROM v_gate_judgment j WHERE j.gate_code=d.gate_code) AS current_blocks,
      (SELECT COUNT(*) FROM gate_event e WHERE e.gate_code=d.gate_code AND e.cleared_at IS NULL) AS open_events,
      (SELECT COUNT(*) FROM gate_event e WHERE e.gate_code=d.gate_code AND e.cleared_at IS NOT NULL) AS cleared_events
    FROM gate_def d ORDER BY d.gate_code`)
  res.json(await Promise.all(defs.map(async (d) => ({ ...d, ...(await gateInfo(d.gate_code)) }))))
})
// 대상의 현재 차단 조회 (읽기 전용)
evidence.get('/gates/judgment', requireAuth, async (req, res) => {
  const t = String(req.query.subjectType ?? ''), id = Number(req.query.subjectId)
  if (!t || !id) throw badRequest('subjectType, subjectId 가 필요합니다')
  const rows = await db.rows<{ gate_code: GateCode }>('SELECT gate_code FROM v_gate_judgment WHERE subject_type=? AND subject_id=?', [t, id])
  res.json(await Promise.all(rows.map((r) => gateInfo(r.gate_code))))
})
// 게이트 이벤트 이력 (감사): 발생·해제와 사유
evidence.get('/gate-events', requirePermission('audit.read', 'grading.admin.read', 'completion.manage'), async (req, res) => {
  const code = String(req.query.gate ?? '')
  res.json(await db.rows(`SELECT e.event_id, e.gate_code, e.subject_type, e.subject_id, e.detail, e.raised_at, e.cleared_at, p.display_name_masked AS cleared_by,
      (SELECT GROUP_CONCAT(w.request_kind) FROM work_request w WHERE w.event_id=e.event_id) AS requests
    FROM gate_event e LEFT JOIN v_user_public p ON p.user_id=e.cleared_by ${code ? 'WHERE e.gate_code=?' : ''} ORDER BY e.event_id DESC LIMIT 200`, code ? [code] : []))
})

// 요청형 게이트의 요청 보내기 (G1·G6·G8). 중복 거부. 해제는 받는 쪽의 해소 행위로만 일어난다
const REQUEST_OF: Partial<Record<GateCode, { kind: string; role: string; perm: Parameters<typeof can>[1] }>> = {
  G1: { kind: 'infosec_rereview', role: 'security', perm: 'intake.operate' },
  G6: { kind: 'rubric_register', role: 'expert', perm: 'grading.admin.read' },
  G8: { kind: 'extra_practice', role: 'trainee', perm: 'completion.manage' }
}
evidence.post('/evidence/:id/requests', requireAuth, async (req, res) => {
  const ev = await db.one<{ event_id: number; gate_code: GateCode; subject_id: number; cleared_at: string | null }>('SELECT event_id, gate_code, subject_id, cleared_at FROM gate_event WHERE event_id=?', [Number(req.params.id)])
  if (!ev) throw notFound('게이트 기록을 찾을 수 없습니다')
  const spec = REQUEST_OF[ev.gate_code]
  if (!spec) throw badRequest('이 게이트는 요청형이 아닙니다')
  if (!can(req.auth!.activeRole, spec.perm)) throw forbidden('현재 역할로는 이 요청을 보낼 수 없습니다')
  if (ev.cleared_at) throw conflict('이미 해소된 게이트입니다')
  if (await db.one('SELECT 1 FROM work_request WHERE event_id=? AND request_kind=?', [ev.event_id, spec.kind])) throw conflict('이미 요청을 보냈습니다. 받는 쪽의 처리를 기다려 주세요')
  let targetUser: number | null = null
  if (ev.gate_code === 'G8') targetUser = await db.num('SELECT sa.trainee_id FROM completion_judgment j JOIN session_assignment sa ON sa.assignment_id=j.assignment_id WHERE j.judgment_id=?', [ev.subject_id])
  await db.exec('INSERT INTO work_request (event_id, request_kind, target_role, target_user, requested_by) VALUES (?,?,?,?,?)', [ev.event_id, spec.kind, spec.role, targetUser, req.auth!.userId])
  res.status(201).json({ ok: true, targetRole: spec.role })
})

// 받은 요청 목록 (역할·대상 사용자 기준). 처리 완료는 연결 게이트 이벤트 해제로 판단한다
async function inbox(role: string, userId: number, jobs: string[]) {
  const reqs = await db.rows<{ request_id: number; request_kind: string; gate_code: GateCode; subject_id: number; detail: string; requested_at: string; cleared_at: string | null; requested_by: string | null; target_user: number | null }>(`
    SELECT w.request_id, w.request_kind, e.gate_code, e.subject_id, e.detail, w.requested_at, e.cleared_at, w.target_user, p.display_name_masked AS requested_by
    FROM work_request w JOIN gate_event e ON e.event_id=w.event_id LEFT JOIN v_user_public p ON p.user_id=w.requested_by
    WHERE w.target_role=? ORDER BY w.request_id DESC`, [role])
  const out = []
  for (const r of reqs) {
    if (r.cleared_at) continue
    if (role === 'trainee' && r.target_user !== userId) continue
    let route = '/work', subject = ''
    if (r.gate_code === 'G1') { route = `/intake/${r.subject_id}`; subject = (await db.one<{ batch_code: string }>('SELECT batch_code FROM intake_batch WHERE batch_id=?', [r.subject_id]))?.batch_code ?? '' }
    if (r.gate_code === 'G3') { route = '/admin/roles'; subject = `인증 시도 #${r.subject_id}` }
    if (r.gate_code === 'G6') {
      const s = await db.one<{ version_id: number; code: string; job_family: string }>('SELECT v.version_id, s.code, s.job_family FROM mission_grading g JOIN practice_run r ON r.run_id=g.run_id JOIN scenario_version v ON v.version_id=r.version_id JOIN scenario s ON s.scenario_id=v.scenario_id WHERE g.grading_id=?', [r.subject_id])
      if (!s || !jobs.includes(s.job_family)) continue
      route = `/scenarios`; subject = s.code
    }
    if (r.gate_code === 'G8') { route = '/runs'; subject = '수료 미충족 항목 보완' }
    out.push({ ...r, route, subject })
  }
  return out
}
const KIND_LABEL: Record<string, string> = { infosec_rereview: '보안성 재검토 요청', access_check: '접근 권한 확인 요청', rubric_register: 'Rubric 등록 요청', extra_practice: '추가 실습 요청' }

evidence.get('/worklist', requireAuth, async (req, res) => {
  const a = req.auth!
  type Item = { kind: 'request' | 'todo'; title: string; detail: string; route: string; count: number; priority: number; tone?: string }
  const items: Item[] = []
  for (const r of await inbox(a.activeRole, a.userId, a.expertJobs)) {
    items.push({ kind: 'request', title: `받은 요청: ${KIND_LABEL[r.request_kind] ?? r.request_kind}${r.subject ? ' · ' + r.subject : ''}`, detail: `${r.requested_by ?? '미식별 사용자'} · ${r.requested_at} · ${r.detail ?? ''}`, route: r.route, count: 1, priority: 0 })
  }
  const n = (sql: string, p: unknown[] = []) => db.num(sql, p)
  const push = (title: string, count: number, route: string, detail: string, priority: number, tone?: string) => { if (count > 0) items.push({ kind: 'todo', title, count, route, detail, priority, tone }) }
  const h = toHolidaySet(await db.rows('SELECT holiday_date FROM holiday'))
  if (a.activeRole === 'trainee') {
    const active = await db.rows<{ run_id: number; code: string; title: string }>('SELECT r.run_id, s.code, s.title FROM practice_run r JOIN scenario s ON s.scenario_id=r.scenario_id WHERE r.trainee_id=? AND r.ended_at IS NULL', [a.userId])
    for (const r of active) push(`이어하기: ${r.code} ${r.title}`, 1, `/practice/${r.run_id}`, '마지막 제출 단계부터 이어서 진행합니다', 1)
    push('아직 실습하지 않은 배정 시나리오', await n(`SELECT COUNT(DISTINCT v.scenario_id) FROM session_assignment sa JOIN training_session ts ON ts.training_session_id=sa.training_session_id
      JOIN curriculum_item ci ON ci.curriculum_id=ts.curriculum_id JOIN scenario_version v ON v.version_id=ci.version_id
      WHERE sa.trainee_id=? AND NOT EXISTS (SELECT 1 FROM practice_run r WHERE r.trainee_id=sa.trainee_id AND r.scenario_id=v.scenario_id AND r.end_kind='finish')`, [a.userId]), '/runs', '실습 목록에서 시작하세요', 2)
    push('확인하지 않은 채점 결과', await n(`SELECT COUNT(*) FROM mission_grading g JOIN practice_run r ON r.run_id=g.run_id JOIN v_grading_status s ON s.grading_id=g.grading_id
      WHERE r.trainee_id=? AND g.confirmed_at IS NULL AND s.grading_status<>'ungraded_g6'`, [a.userId]), '/gradings', '결과를 확인하거나 판정 오류를 신고하세요', 3)
    push('전문가 검토 대기 중인 결과', await n(`SELECT COUNT(*) FROM mission_grading g JOIN practice_run r ON r.run_id=g.run_id JOIN v_grading_status s ON s.grading_id=g.grading_id
      WHERE r.trainee_id=? AND s.display_status IN ('appeal_pending','narrative_withheld_g7')`, [a.userId]), '/gradings', '확정 점수 아님 · 담당 전문가가 확정합니다', 4, 'wait')
  } else if (a.activeRole === 'expert') {
    if (a.expertJobs.length) {
      const q = await db.rows<{ occurred_at: string; item_kind: string }>('SELECT occurred_at, item_kind FROM v_expert_queue WHERE job_family IN (?)', [a.expertJobs])
      const delayed = q.filter((x) => isOverdue(new Date(String(x.occurred_at).replace(' ', 'T')), new Date(), h, config.expertDelayBusinessDays)).length
      push('지연: 3영업일을 넘긴 보류·이의 건', delayed, '/expert/queue', '큐 맨 위에 표시됩니다', 1, 'block')
      push('평가 보류 건 (점수 확정 대기)', q.filter((x) => x.item_kind === 'withheld').length, '/expert/queue', '서술 항목 AI 보조 평가가 보류된 건', 2)
      push('판정 오류 이의 건', q.filter((x) => x.item_kind === 'appeal').length, '/expert/queue', '유지 또는 변경으로 처리', 3)
      push('게시 차단(G2) 초안', await n("SELECT COUNT(*) FROM v_version_display WHERE display_status='publish_blocked_g2' AND job_family IN (?)", [a.expertJobs]), '/scenarios', '조문이 연결되지 않은 단계가 있습니다', 4, 'block')
      push('작성 중인 초안', await n("SELECT COUNT(*) FROM v_version_display WHERE display_status='draft' AND job_family IN (?)", [a.expertJobs]), '/scenarios', '게시 점검 후 게시하세요', 5)
    }
  } else if (a.activeRole === 'hr') {
    push('새 판이 게시된 과정 (교체 필요)', await n('SELECT COUNT(DISTINCT curriculum_id) FROM v_assignment_stale'), '/curricula', '이 과정으로는 새 배정이 막힙니다(H3). 최신 게시 판으로 교체하세요', 1, 'block')
    push('미배정 신입사원', await n("SELECT COUNT(*) FROM user_role ur WHERE ur.role='trainee' AND NOT EXISTS (SELECT 1 FROM session_assignment s WHERE s.trainee_id=ur.user_id)"), '/curricula', '과정에 배정하세요', 2)
    push('발급 실패 재시도 대상 (G9)', await n("SELECT COUNT(*) FROM v_assignment_issue WHERE issue_status='failed_g9'"), '/curricula', '수료 화면에서 재시도하세요', 3, 'block')
    push('발급 대기 (충족 판정)', await n("SELECT COUNT(*) FROM v_assignment_issue WHERE issue_status='met_not_issued'"), '/curricula', '수료증을 발급하세요', 4)
    push('재판정 결과 미충족 / 미충족 (G8)', await n("SELECT COUNT(*) FROM v_assignment_issue WHERE issue_status='unmet_g8'"), '/curricula', '추가 실습을 요청한 뒤 재판정하세요', 5, 'wait')
    push('수료 판정 전 배정', await n("SELECT COUNT(*) FROM v_assignment_kpi WHERE judgment_status='not_judged' AND done_scenarios=total_scenarios"), '/curricula', '모든 시나리오를 이수했습니다. 판정하세요', 6)
  } else if (a.activeRole === 'it') {
    push('잔존 민감정보 차단 (G0)', await n("SELECT COUNT(*) FROM v_intake_status WHERE intake_status='blocked_g0'"), '/intake', '처리 방식을 바꿔 재변환하세요', 1, 'block')
    push('보안성 검토 미통과 보류 (G1)', await n("SELECT COUNT(*) FROM v_intake_status WHERE intake_status='held_g1'"), '/intake', '보안 담당자에게 재검토를 요청하세요', 2, 'block')
    push('탑재 승인 대기', await n(`SELECT COUNT(*) FROM v_intake_status s WHERE s.intake_status='awaiting_approval'`), '/intake', '보안성 검토 통과 후 승인할 수 있습니다', 3)
    push('변환 진행 중인 반입 건', await n("SELECT COUNT(*) FROM v_intake_status WHERE intake_status='transforming'"), '/intake', '변환·점검을 실행하세요', 4)
    if (!(await providerApproved())) items.push({ kind: 'todo', title: 'AI 공급원 보안성 검토 통과 기록 없음', count: 1, route: '/admin/llm', detail: 'AI 피드백이 조문 원문으로 대체되고 서술 항목은 평가 보류됩니다', priority: 5, tone: 'block' })
  } else if (a.activeRole === 'security') {
    push('보안성 검토 결과 입력 대기', await n(`SELECT COUNT(*) FROM v_intake_status s WHERE s.intake_status='awaiting_approval'
      AND NOT EXISTS (SELECT 1 FROM infosec_review i WHERE i.batch_id=s.batch_id)`), '/intake', '통과·미통과와 근거 문서 번호를 입력하세요', 1)
    if (!(await providerApproved())) items.push({ kind: 'todo', title: 'AI 공급원 보안성 검토 결과 입력 필요', count: 1, route: '/admin/llm', detail: '통과 기록이 없으면 AI 로 전송하지 않습니다', priority: 2, tone: 'block' })
    push('최근 7일 AI 전송 기록', await n('SELECT COUNT(*) FROM llm_transmission WHERE sent_at >= NOW() - INTERVAL 7 DAY'), '/admin/llm', '전송 내용 감사', 3)
  } else if (a.activeRole === 'admin') {
    push('미채점 (Rubric 미등록, G6)', await n("SELECT COUNT(*) FROM v_grading_status WHERE display_status='ungraded_g6'"), '/admin/gradings', '전문가에게 Rubric 등록을 요청하세요', 1, 'block')
    push('이의 검토 대기', await n("SELECT COUNT(*) FROM v_grading_status WHERE display_status='appeal_pending'"), '/admin/gradings', '담당 직무 전문가가 처리합니다', 2, 'wait')
    push('서술 평가 보류 (G7)', await n("SELECT COUNT(*) FROM v_grading_status WHERE display_status='narrative_withheld_g7'"), '/admin/gradings', '담당 직무 전문가가 확정합니다', 3, 'wait')
  }
  res.json(items.sort((x, y) => x.priority - y.priority))
})

// 역추적 (FR-083): 점수·집계·탑재 값·차단의 근거
evidence.get('/trace/:type/:id', requirePermission('audit.read', 'completion.manage', 'expert.queue', 'grading.admin.read'), async (req, res) => {
  const id = Number(req.params.id), type = String(req.params.type)
  if (type === 'grading_line') {
    const line = await db.one<{ grading_id: number; step_id: number }>('SELECT * FROM v_effective_line WHERE line_id=?', [id])
    if (!line) throw notFound()
    res.json({
      line, rubric: await db.one('SELECT step_no, step_type, rubric_criteria, rubric_max_score FROM scenario_step WHERE step_id=?', [line.step_id]),
      resolution: await db.one('SELECT r.decision, r.score, r.reason, r.resolved_at, p.display_name_masked AS resolved_by FROM expert_resolution r JOIN v_user_public p ON p.user_id=r.resolved_by WHERE r.line_id=?', [id]),
      transmissions: await db.rows('SELECT transmission_id, provider_key, result, sent_at FROM llm_transmission WHERE line_id=?', [id]),
      gates: await db.rows("SELECT gate_code, detail, raised_at, cleared_at FROM gate_event WHERE gate_code='G7' AND subject_id=?", [id])
    })
  } else if (type === 'assignment') {
    res.json({
      targets: await db.rows('SELECT t.scenario_id, t.run_id, t.version_id, t.ended_at, o.rate_pct, d.display_status FROM v_judgment_target_run t LEFT JOIN v_objective_rate o ON o.run_id=t.run_id AND o.assignment_id=t.assignment_id JOIN v_run_display d ON d.run_id=t.run_id WHERE t.assignment_id=?', [id]),
      judgments: await db.rows('SELECT j.judgment_id, j.result, j.judged_at, c.objective_rate_pct, c.source_note FROM completion_judgment j JOIN completion_criteria c ON c.criteria_id=j.criteria_id WHERE j.assignment_id=? ORDER BY j.judgment_id DESC', [id])
    })
  } else if (type === 'loaded_dataset') {
    const d = await db.one<{ batch_id: number; run_id: number; review_id: number }>('SELECT * FROM loaded_dataset WHERE dataset_id=?', [id])
    if (!d) throw notFound()
    res.json({
      dataset: d, batch: await db.one('SELECT batch_code, intake_mode, created_at FROM intake_batch WHERE batch_id=?', [d.batch_id]),
      residual: await db.rows('SELECT result, checked_at FROM residual_check WHERE run_id=?', [d.run_id]),
      review: await db.one('SELECT result, doc_no, reviewed_at FROM infosec_review WHERE review_id=?', [d.review_id]),
      fields: await db.rows('SELECT f.field_name, f.sensitivity_kind, f.treatment FROM intake_field f WHERE f.batch_id=?', [d.batch_id])
    })
  } else throw badRequest('역추적 대상은 grading_line, assignment, loaded_dataset 입니다')
})
