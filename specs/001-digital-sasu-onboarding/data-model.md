# Data Model: 디지털 사수 온보딩 시뮬레이터

**기준선**: `design/ddbm_ddl.sql`(테이블 43, 뷰 14, 트리거 12)과 `design/SD_03`. 컬럼 전체는 기준선을 보고, 이 문서는 모듈별 구성과 **기준선에 대한 변경**을 정의한다. `design/` 원본은 고치지 않고 마이그레이션으로 적용한다.

## 모듈별 테이블

쓰기 소유는 모듈당 배타적이다(SD_04 §3). 굵은 글자는 추가 테이블이다.

| 모듈 | 테이블 |
|---|---|
| M01 | `app_user`, `user_role`, `auth_attempt`, **`user_role_audit`**, **`expert_job`**, **`holiday`** |
| M02 | `intake_batch`, `intake_source`, `intake_field`, `transform_run`, `masked_value` |
| M03 | `residual_check`, `infosec_review`, **`llm_provider_review`** |
| M04 | `loaded_dataset` |
| M05 | `sop_document`, `sop_clause`, `clone_error_message`, **`clone_screen`**, **`clone_field`** |
| M06 | `scenario`, `scenario_version`, `task_candidate`, `version_task`, `scenario_mission`, `scenario_step`, `step_choice`, `step_clause_link`, `exception_case` |
| M07 | `curriculum`, `curriculum_item`, `training_session`, `session_assignment` |
| M08 | `practice_run`, `step_attempt`, `step_input_value`, `validation_error`, `sandbox_error` |
| M09 | `feedback_turn`, `feedback_citation` |
| M10 | `mission_grading`, `grading_line`, `appeal`, **`expert_resolution`** |
| M11 | `completion_judgment`, `judgment_unmet_item`, **`completion_criteria`** |
| M12 | `certificate_issue` |
| M13 | `gate_def`, `gate_event`, `work_request` |
| M14 | **`llm_transmission`** |

합계 52개. 의존 추가: M09·M10 → M14 → M03, M08 → M05(클론 정의). 순환은 없다.

## 추가 테이블

| 테이블 | 주요 필드 | 규칙 | 근거 |
|---|---|---|---|
| `user_role_audit` | user_id, role, action(grant/revoke), changed_by, changed_at | 추가만 가능 | FR-006 |
| `llm_provider_review` | provider_key, result(pass/fail), reviewed_at, recorded_by(보안 담당자), doc_no(근거 문서 번호, 필수) | 공급원별 최신 결과가 pass일 때만 전송 | FR-055 |
| `llm_transmission` | provider_key, purpose(feedback/narrative), turn_id 또는 line_id, payload, sent_at, result | 대상은 둘 중 하나만. 수정·삭제 없음. 열람은 보안 담당자 역할만(IT·관리자 불가) | FR-084, SC-013 |
| `clone_screen` | version_id, screen_key, program_name, title | 판에 귀속(PK는 version_id+screen_key). 게시된 판의 정의는 수정·삭제 거부(트리거). 등록·갱신은 담당 직무 전문가가 M05 서비스로 하며 갱신은 새 판의 복사본에서만. 시드는 가상 프로그램임을 표시 | FR-026, FR-046, F7 |
| `clone_field` | version_id, screen_key, field_key, label, field_type, rule(선언형), error_code, dataset_field_name | `error_code`는 오류 원문 FK | FR-046, F7 |
| `expert_resolution` | line_id, appeal_id, decision(keep/change/score), score, basis_clause_id, reason, resolved_by, resolved_at | 사유 필수, 배점 이내, 연결 조문만. 추가만 가능. `line_id`·`appeal_id` 각각 UNIQUE라 먼저 확정한 한 행만 유효하고 후행은 거부. 확정자가 실습자·이의 신고자이면 거부 | FR-063, FR-064 |
| `completion_criteria` | objective_rate_pct, decided_by, decided_at, source_note, effective_from | 초기 행 80%, 소유자 결정 2026-11-07. 추가만 가능 | FR-072, FR-076 |
| `expert_job` | user_id, job_family(급여·회계·영업) | 복합 PK. 전문가는 1개 이상(서비스 강제). 변경은 `user_role_audit`에 이력 | FR-006 |
| `holiday` | holiday_date PK, name, registered_by, registered_at | IT가 관리. 비어 있으면 토·일만 제외 | FR-057, A24 |
| `schema_migration` | version, applied_at | 러너 전용, 모듈 소유 없음 | R4 |

## 기존 테이블 변경

| 대상 | 변경 | 근거 |
|---|---|---|
| `scenario_step` | `clone_screen_key`, `situation_text` 추가(같은 판의 `clone_screen` 참조) | F7, FR-026 |
| `scenario_version` | `revision` 추가(동시 저작 충돌 검출) | Edge Case |
| `appeal` | `step_id` 추가, `note` 필수 + 10~500자 CHECK | FR-058 |
| `work_request` | `requested_by` NULL 허용, `requester_auth_id` 추가, 둘 중 하나 필수 CHECK | F4 |
| `gate_event` | `chk_ge_g7_wall` 제거 | Q3 |
| `completion_judgment` | `criteria_ref` → `criteria_id` FK, 신규 판정은 필수 | Q1 |
| `app_user.job_family` | 신입사원 직무로만 사용. 전문가의 담당 직무는 `expert_job` | US7 |
| `user_role.role` | `security`(보안 담당자) 추가 | FR-002, A5 |
| `user_role_audit` | `job_family` NULL 허용 컬럼 추가 | FR-006 |
| `infosec_review` | `doc_no` 필수, `recorded_by` = 보안 담당자 | A5 |
| `practice_run` | status에 `aborted` 추가. 생성 열 `active_key`(진행 중일 때만 user_id+scenario_id, 아니면 NULL) UNIQUE로 시나리오당 진행 중 1개 보장 | FR-049 |
| 민감 입력 | 점검에 걸린 자유 입력은 `feedback_turn`, `step_input_value`에 저장하지 않음(서비스 강제) | FR-055 |

## 뷰 변경

| 뷰 | 변경 | 근거 |
|---|---|---|
| `v_gate_judgment` | G4: 같은 실습·단계의 **최신 시도**만. G5: 같은 시도의 **최신 응답 턴**만. G7: 전문가 확정이 없는 보류 행만 | F3, Q3 |
| `v_grading_status` | 이의는 미처리 건만, 보류는 미확정 건만 반영 | Q3 |
| `v_assignment_kpi` | 판정 대상 뷰 기준으로 재작성. 이수는 시나리오 단위. 상태는 표시 상태 하나로 상호 배타 집계. `issue_status` 분리 | F1, F2, F5, SD_04 §9-4 |
| **`v_effective_line`**(신규) | 채점 행 + 최신 전문가 확정 = 표시·집계용 점수 | FR-064 |
| **`v_judgment_target_run`**(신규) | 배정·시나리오별 최신 종료 실습(`aborted` 제외) | FR-072 |
| **`v_objective_rate`**(신규) | 판정 대상 실습의 분기·입력 폼 득점 합 / 배점 합 | FR-076 |
| **`v_expert_queue`**(신규) | 미확정 보류와 미처리 이의를 직무, 발생 시각과 함께. 지연(3영업일)은 공휴일 목록이 필요해 서비스에서 계산 | FR-057 |
| **`v_assignment_issue`**(신규, M12) | 발급 상태 | SD_04 §9-4 |
| **`v_assignment_stale`**(신규) | 현재 게시 판이 아닌 판을 담은 배정 과정 | FR-032 |

## 트리거 변경

| 트리거 | 변경 | 근거 |
|---|---|---|
| `trg_version_bu` | 끊긴 분기와 종단 없음 게시 거부 추가 | F6, FR-023 |
| `trg_assignment_bi`(신규) | 현재 게시 판이 아닌 판을 담은 커리큘럼으로 새 배정 거부 | FR-031 |
| `trg_resolution_bi`(신규) | 배점 초과, 연결 안 된 조문, 대상 없는 확정, 실습자·이의 신고자 본인의 확정 거부 | FR-063 |
| `trg_step_bu/bd`, 선택지·미션·예외 케이스 | 게시 판 불변을 나머지 테이블로 확대. SD_03은 앱 책임으로 뒀으나 원칙 II의 쓰기 경로 강제를 위해 추가 | FR-024 |

## 판정 규칙

**수료(FR-072, FR-076)**: 배정의 판정 대상 실습 기준으로 다음을 모두 만족하면 `met`이다.

1. 커리큘럼의 모든 시나리오에 판정 대상 실습이 있다.
2. 판정 대상의 표시 상태에 미채점, 서술 평가 보류, 이의 검토 대기가 없다.
3. 시나리오마다 객관 항목 득점률이 현재 기준 이상이다.

서술 항목은 득점률에 넣지 않는다. 판정 행은 적용 기준을 참조하고 불변이다.

**정답 판정(A10, D-14)**: `model_answer`는 필드별 값의 구조화 텍스트이며 제출과 완전 일치를 비교한다.

## 상태 전이

상태는 대부분 뷰로 계산하고, 저장 상태는 `scenario_version.status` 하나다.

| 대상 | 상태와 전이 |
|---|---|
| 시나리오 판 | 초안 ↔ 게시 차단(G2·구조) → 게시 → 이전 판(더 높은 판 게시). 게시 후 되돌림 없음 |
| 반입 건 | 변환 중 → 점검 차단(G0) ↔ 재변환 → 승인 대기 ↔ 탑재 보류(G1) → 탑재 완료 |
| 실습 | 진행 → 종료(`finish`/`retry`) 또는 중단(`aborted`, 새로 시작 시). 시나리오당 진행 중 1개. 재실습은 새 행과 `retry_of` |
| 피드백 턴 | 대기 → 일치 / 불일치(G5) / 시간 초과. 재분석은 새 턴 |
| 채점 표시 | 채점 중 → 정상 / 미채점(G6) / 서술 평가 보류(G7) / 이의 검토 대기. 보류와 이의는 전문가 확정 시 정상(전문가 확정 표시). 미채점은 해당 실습에서 끝나고 재실습으로 대체 |
| 수료·발급 | 미판정 → 충족 / 미충족(G8) → 재판정. 충족 → 발급 완료 / 발급 실패(G9) → 재시도 |
| 게이트 이벤트 | 열림 → 해제(`cleared_at`). 대상별 열린 건 1개 |

## 시험 범위

- 기준선의 V01~V36을 그대로 통과해야 하되, 변경으로 기대값이 바뀐 V29(G7 해제 기록 거부)와 V33은 새 규칙으로 고쳐 쓴다.
- F1~F6 각각의 재현 시험을 추가한다. 변경 전 스키마에서 재현을 먼저 확인해, 설계 검토가 문서 분석에 그쳤던 부분을 실행으로 검증한다.
