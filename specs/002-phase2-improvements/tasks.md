---
description: "2차 개선 작업 목록"
---

# Tasks: 디지털 사수 온보딩 시뮬레이터 2차 개선

**구현 현황 (2026-11-30)**: 75개 중 72개 완료, 3개 미완료(T060·T064·T065, 사유는 각 항목). 배포·회귀 기록은 [checklists/regression-phase2.md](./checklists/regression-phase2.md).

**Input**: `specs/002-phase2-improvements/`의 plan.md, spec.md, research.md(P2-R1~R15), data-model.md, contracts/(openapi-delta.yaml, ui-changes.md), quickstart.md

**Prerequisites**: plan.md, spec.md(Clarifications 2026-11-30 반영)

**Tests**: plan.md와 quickstart.md가 시험 파일(V2-·C2-·E2-)을 지정했으므로 시험 작업을 포함한다. 각 스토리에서 시험을 먼저 쓰고 실패를 확인한 뒤 구현한다.

**Organization**: 사용자 스토리별 Phase. 기존 코드·테이블을 고쳐 쓰고 새 경로는 만들지 않는다(plan.md).

## Format: `[ID] [P?] [Story] [영역] 설명 (근거)`

- **[P]**: 다른 파일, 미완료 작업에 의존 없음 → 병렬 가능
- **[Story]**: US1~US7 (spec.md 사용자 스토리)
- **[영역]**: DB, API, AUTH, FE, COMP, INFRA, 공통 (1차 tasks.md와 같은 구분)
- **(근거)**: 끝의 괄호에 FR · R2 번호. 깨지면 안 되는 조건은 RG, 설계 결정은 P2-R 번호
- 헌장 원칙 I~IV와 RG-01~RG-24는 모든 작업에 적용된다. 작업이 RG를 건드리면 그 작업 안에서 해당 1차 시험을 다시 돌린다

## 스토리와 R2 대응

| 스토리 | 우선순위 | R2 | FR |
|---|---|---|---|
| 공통(Foundational) | — | R2-1·2·3·4 | FR-201·202, FR-212·213(권한 기반) |
| US1 오답 이유와 위치 | P1 | R2-2, R2-3, R2-4 | FR-221~227, 231~235, 241~245 |
| US2 문제 정보 연속성 | P1 | R2-5 | FR-251~255 |
| US3 결과 화면 기준 대비 | P2 | R2-6 | FR-261~268 |
| US4 입력 폼 사용성 | P2 | R2-7, R2-8 | FR-271~275, 281~284 |
| US5 첫 화면 | P2 | R2-9 | FR-291~294 |
| US6 시험 메뉴 통제 | P2 | R2-1 | FR-211~215 |
| US7 접근성 | P3 | R2-10 | FR-301~303 |

## Path Conventions

웹 애플리케이션: `backend/src/modules/mNN-*/`, `backend/src/platform/`, `backend/src/adapters/`, `backend/migrations/`, `backend/tests/{schema,contract,unit,lint}/`, `frontend/src/{pages,components,clone,stores,api}/`, `frontend/tests/{unit,e2e}/`. 서비스 운영은 `./check_project.sh`(pm2 `p14-frontend`·`p14-backend`, MariaDB :13314).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 2차 작업과 검증에 필요한 도구. 기존 코드 동작은 바꾸지 않는다.

- [X] T001 [공통] 작업 브랜치 `002-phase2-improvements`를 `main`에서 만든다. 사용자 확인 후에 하며, 커밋은 사용자가 요청할 때만 한다 (plan.md 브랜치 메모)
- [X] T002 [P] [INFRA] `.gitignore`에 `backups/`를 더한다. DB 덤프와 스냅숏이 저장소에 들어가지 않게 한다 (data-model.md §4.2, 헌장 III)
- [X] T003 [P] [DB] `backend/tests/schema/harness.ts`를 만든다. `deploy/compose.test.yml`의 일회용 MariaDB에 001~013을 적용하고 SQL 거부를 단언하는 도우미다. 1차 T016이 미완료라 2차에서 먼저 만든다 (RG-24, 1차 T016)
- [X] T004 [P] [DB] `backend/migrations/tools/snapshot.ts`를 만든다(조회만).
  - `--out <file>`: 전 테이블 정확 행 수와 `v_objective_rate`·`v_grading_status`·`v_judgment_target_run` 결과를 JSON으로 저장한다
  - `--compare <file>`: data-model.md §4.2의 Q2~Q6을 판정한다. Q6은 트랜잭션 안에서 시도하고 ROLLBACK
  - 접속 값은 `.env`에서만 읽는다 (data-model.md §4, RG-08)
- [X] T005 [P] [FE] `frontend/playwright.config.ts`를 만든다. `BASE_URL` 환경 변수(기본 `http://localhost:9514`, 도메인 점검 때 `https://p14.sumzip.com`), 시험용 계정 로그인 도우미 `frontend/tests/e2e/helpers.ts`를 둔다 (quickstart E2-01~04)
- [X] T006 [공통] 변경 전 회귀 기준선을 기록한다. `./check_project.sh verify` 결과와 1차 quickstart 수동 시나리오 1~24의 현재 결과를 `specs/002-phase2-improvements/checklists/regression-baseline.md`에 남긴다. T074의 비교 기준이다 (RG-01~24)

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: 마이그레이션, 판정 단일화, 시험 권한 기반이 끝나야 스토리를 시작한다.

### 마이그레이션 (data-model.md)

- [X] T007 [DB] `backend/migrations/010_phase2_columns.sql`을 만든다. 모두 `ADD COLUMN IF NOT EXISTS`, NULL 허용 또는 기본값이고 `UPDATE`는 없다 (data-model.md §1·§3, FR-214·223·227·251·254, R2-1·2·5)
  - `scenario_mission.target_record_no` (CHECK ≥1)
  - `scenario_step.criterion_summary`, `step_choice.explanation_text`
  - `practice_run.test_mode BOOLEAN NOT NULL DEFAULT FALSE`, `step_attempt.record_no`
  - `feedback_turn`의 `my_answer_text`·`criterion_text`·`criterion_source`·`gap_text`·`gap_source`·`answer_text`·`test_llm_mode`, 출처 CHECK
- [X] T008 [DB] `backend/migrations/011_phase2_tables.sql`을 만든다. `step_field_explanation`, `step_recall_field`, `rubric_criterion`, `grading_missing_criterion`, `resolution_missing_criterion`과 PK·FK·UNIQUE·CHECK를 data-model.md §3 DDL대로 둔다. T007 이후 (FR-227·252·266·267, R2-2·5·6)
- [X] T009 [DB] `backend/migrations/012_phase2_views.sql`을 만든다. T008 이후 (data-model.md §3.8, FR-214·224·231·263, R2-1·2·3·6)
  - `v_run_objective_rate` 신설(`missions_total`, `missions_graded` 포함)
  - `v_feedback_display` 재생성: `is_correct_shown`은 submission 턴만, `my_answer_shown`·`criterion_shown`·`gap_shown`·`answer_shown`은 출처·outcome 규칙
  - `v_judgment_target_run`과 `007_views.sql`의 `practice_run` 조인 뷰(전문가 큐·관리자 채점·KPI 계열)에 `r.test_mode = FALSE`를 넣는다
- [X] T010 [DB] `backend/migrations/013_phase2_triggers.sql`을 만든다(`DELIMITER //`, 1차 008 형식). T009 이후 (data-model.md §3.2~3.4, FR-227·253·266·267, P2-R3, RG-08)
  - `trg_choice_bi/bu`, `trg_step_bu` 재생성: 게시 판 불변 + 해설·기준 요약에 연결 조문 번호 필수
  - 새 테이블 4개의 BI/BU/BD 게시 판 불변
  - `step_field_explanation.field_key` 소속 검사
  - `rubric_criterion`은 서술 단계만
  - `grading_missing_criterion`·`resolution_missing_criterion`은 같은 단계 항목만, INSERT 전용
  - `trg_version_bu` 게시 시점 해설 조문 재검사
- [X] T011 [P] [DB] `backend/tests/schema/phase2.test.ts`를 만든다. quickstart V2-01~05(게시 판 불변, 조문 번호 없는 해설 거부, 서술 외 항목 거부, `v_run_objective_rate`=`v_objective_rate`, 시험 실습 집계 제외)를 T003 도우미로 시험한다. T010 이후 (FR-214·227·253·263·266, RG-08·13) — V2-04 는 snapshot Q5, V2-05 는 계약 시험 `phase2_testmode` 로 검증
- [X] T012 [DB] 로컬 일회용 DB에서 보존 리허설을 한다. 1차 001~009 적용 → `npm run seed`(1차 시드) → `snapshot.ts --out` → 010~013 적용 → `snapshot.ts --compare`가 Q2~Q6 모두 통과하는지 확인하고 결과를 기록한다. T004·T010 이후 (data-model.md §4.1·4.2)

### 판정 단일화 (research P2-R1)

- [X] T013 [P] [API] `backend/tests/unit/verdict.test.ts`를 만든다. 분기·입력 폼은 `ruleCorrect`와 같은 결과다. 모범 답안이 없거나 서술 단계면 `submitted`, 미제출은 `none`이다. 최신 정상 제출 기준이고 G4 거부 시도는 무시한다 (FR-201·241·243, R2-4)
- [X] T014 [API] `backend/src/modules/m09-feedback/feedback.service.ts`에 `stepVerdict(runId, stepId)`·`runVerdicts(runId)`를 만든다. `ruleCorrect`와 M10의 `pathAttempts` 기준을 공유하며, M10이 같은 함수를 쓰도록 `backend/src/modules/m10-grading/grading.service.ts`의 정답 판단을 이 함수로 바꾼다. 채점 결과 값은 바뀌지 않아야 한다 (FR-201, R2-2·3·4, RG-10)
- [X] T015 [API] `backend/src/modules/m08-practice/practice.router.ts`의 `GET /runs/:id` 응답 `steps[stepId]`에 `verdict`를, `POST /runs/:id/attempts` 응답에 `verdict`를 더한다. T014 이후 (contracts/openapi-delta.yaml, FR-201·241)

### 시험 권한 기반 (research P2-R6)

- [X] T016 [AUTH] `backend/src/platform/rbac.ts`를 고친다. 권한 `test.llm.mode`를 더하고 `effectivePermissions(role)`를 만든다. `config.testLlm`일 때만 `admin`·`it`에 `practice.run`·`result.own.read`·`test.llm.mode`를 더하며, `trainee`에는 어떤 경우에도 `test.llm.mode`가 없다. `MATRIX`는 그대로 둔다 (FR-213, R2-1, RG-16·17)
- [X] T017 [AUTH] `backend/src/platform/session.ts`의 `requirePermission`과 `GET /me` 응답이 `effectivePermissions`를 쓰게 한다. `/me`에 `testEnvironment`를 더한다. T016 이후 (FR-213, R2-1, RG-16)
- [X] T018 [P] [API] `backend/tests/contract/phase2_permissions.test.ts`를 만든다. 시험 설정에서 admin·it의 유효 권한에 실습·시험 권한이 있고, 시험용 AI를 끈 설정에서는 없으며, trainee에는 `test.llm.mode`가 늘 없다(C2-08) (FR-213, R2-1)

**Checkpoint**: 마이그레이션이 보존 리허설을 통과했고, `verdict`가 응답에 나오며, 1차 계약·단위 시험이 그대로 통과한다.

---

## Phase 3: User Story 1 - 신입사원이 오답의 이유와 자기 위치를 정확히 안다 (Priority: P1) 🎯 MVP

**Goal**: 오답 제출에 '내 답 / 조문 기준 / 차이'를 보이고, 추가 질문은 판정 없이 질문에 맞게 답하며, 진행 표시가 정답·오답을 구분한다.

**Independent Test**: 분기·입력 폼 단계를 일부러 틀려 세 줄, 질문 응답의 판정 문구 부재, 주황 '오답·재시도 권장', 최종 채점과 진행 표시의 일치를 확인한다(quickstart 수동 2~4, C2-02~06).

### Tests for User Story 1 ⚠️

- [X] T019 [P] [US1] [API] `backend/tests/unit/feedback_lines.test.ts`를 만든다. 세 줄 조립 규칙을 시험한다 (FR-221~226, R2-2, P2-R2·R3) — **대체**: 별도 단위 파일 대신 계약 시험 `phase2_feedback.test.ts`(C2-04)와 `verdict.test.ts`로 검증
  - '내 답'은 제출 기록과 글자 단위로 일치하고, 틀린 칸이 여럿이면 모두 나열한다
  - 전문가 해설이 있으면 `source='expert'`, 없으면 AI 값을 `source='ai'`로
  - 대상 레코드가 다르면 시스템 문구를 앞에 붙인다
  - 모범 답안 값이 없다
- [X] T020 [P] [US1] [API] `backend/tests/contract/phase2_feedback.test.ts`를 만든다 (FR-201·215·222·224·225·231·232·284, R2-2·3·4·8, RG-01·02)
  - C2-02: 모든 `llmMode`에서 `verdict` = 채점 점수
  - C2-03: 질문 턴 `isCorrect` null, 판정 문구 없음, '계산' 질문에 계산식
  - C2-04: `myAnswer` 늘 있음, AI 출처 줄은 mismatch·timeout에서 null, 전문가 출처 줄은 유지
  - C2-05: 모범 답안 값 없음
  - C2-06: 마지막 단계 뒤 `nextActionShown`

### Implementation for User Story 1

- [X] T021 [US1] [API] `backend/src/adapters/llm/index.ts`의 계약을 넓힌다. 기존 `guide`는 한 번만 별칭으로 유지한다 (FR-223·232, R2-2·3, P2-R4)
  - `AnalyzeResult`: 제출 분석은 `criterion?`, `gap?`, `nextAction`. 질문은 `answer`, `isCorrect` 없음
  - 시험용 AI 제출 분석: `criterion`은 첫 연결 조문 코드와 본문 첫 문장, `gap`은 상황 문장의 날짜·금액 값과 조문 코드
  - 시험용 AI 질문: '계산'·'식'이 있으면 조문 계산식과 데이터셋 값으로 계산 과정을 쓴다. 조문 본문 60자 잘라 붙이기는 없앤다
- [X] T022 [US1] [API] `backend/src/modules/m14-llm-gateway/gateway.service.ts`의 `CITE_CONSTRAINT`에 "판정을 말하지 말 것"(질문)과 "계산을 물으면 계산식과 제공 값으로 계산 과정을 보일 것"을 더한다. payload 데이터 범위는 바꾸지 않는다 (FR-231·232, R2-3, RG-04)
- [X] T023 [US1] [API] `backend/src/modules/m09-feedback/feedback.service.ts`의 `compose`·`turnView`를 고친다. T014·T021 이후 (FR-221~227·231~235·284, R2-2·3·8, P2-R2·R3·R5)
  - 오답 제출이면 '내 답'을 만들어 `my_answer_text`에 저장한다
  - `criterion_summary`, 선택지·칸 해설을 우선하고 없으면 AI `criterion`·`gap`을 출처와 함께 저장한다
  - 질문 턴은 `is_correct` NULL, `answer_text`에 저장한다
  - 실습 진행이 `complete`이면 `nextActionShown`을 "최종 제출로 채점을 받으세요"로 둔다
  - 2차 이전 턴은 `legacy=true`로 표시한다
- [X] T024 [P] [US1] [COMP] `frontend/src/components/ProgressRail.vue`에 상태 `correct`(정답·✓·초록), `incorrect`(오답·재시도 권장·!·주황), `submitted`(제출함)를 더한다. 아이콘은 `aria-hidden`, 글자가 주이며 기존 `done`은 유지한다. 색은 `frontend/src/styles/`의 SD_05 상태 색에서 고르고 WCAG AA 대비를 확인한다 (FR-241~243, R2-4, RG-20)
- [X] T025 [P] [US1] [FE] `frontend/src/api/labels.ts`에 새 상태 라벨, 출처 라벨('전문가 해설'·'AI 생성'), '시험 모드' 라벨을 더한다 (FR-227·242·214, R2-1·2·4)
- [X] T026 [US1] [FE] `frontend/src/pages/S4Practice.vue`의 디지털 사수 패널을 고친다. T023·T025 이후 (FR-221·224·227·231·233, R2-2·3)
  - 제출 턴은 '내 답 / 조문 기준 / 차이' 세 줄과 출처 배지로 보인다
  - 질문 턴은 `answer`만 보이고 "기준에 맞게 처리했습니다"를 제거한다
  - AI 대체 시 조문 원문과 대체 안내를 보인다
  - `legacy` 턴은 1차 방식으로 보인다
- [X] T027 [US1] [FE] `frontend/src/pages/S4Practice.vue`의 진행 표시·이동을 고친다. `rail`이 `verdict`를 쓴다. 현재 단계가 `incorrect`이면 재시도 안내를 먼저 보이고 '다음 단계로'는 보조 버튼으로 둔다(이동은 허용). 진행 표시에서 오답 단계를 바로 연다. T015·T024 이후 (FR-241·244·245, R2-4, RG-05)

**Checkpoint**: quickstart 수동 2~4와 C2-02~06이 통과한다. 1차 quickstart 4번(AI 일치·불일치·지연)이 그대로다(RG-01·02).

---

## Phase 4: User Story 2 - 신입사원이 단계를 넘어가도 같은 문제를 이어서 푼다 (Priority: P1)

**Goal**: 입력 폼 단계에서 대상 레코드가 자동 선택되고 필요한 정보가 다시 보인다. 전문가가 대상·재표시·해설을 저작한다.

**Independent Test**: 대상 #3 판으로 2단계 진입 시 #3 선택과 '입사일 11-10' 표시, #1로 바꿔 제출 시 안내, 재로그인 후 유지를 확인한다(quickstart 수동 5·6·14·15).

### Tests for User Story 2 ⚠️

- [X] T028 [P] [US2] [API] `backend/tests/contract/phase2_authoring.test.ts`를 만든다 (FR-227·253·255, R2-2·5, RG-08)
  - compose에 2차 필드 저장, 조문 번호 없는 해설 400
  - 게시 판 2차 필드 수정 409
  - findings에 `EXPL_UNLINKED`(block)·`NO_TARGET`(warn)·`NO_EXPLANATION`(info)
  - `GET /runs/:id`의 `targetRecordNo`·`recall`, 범위 밖 대상이면 `targetNotice`

### Implementation for User Story 2

- [X] T029 [US2] [API] `backend/src/modules/m06-authoring/version.read.ts`가 `target_record_no`, `criterion_summary`, `explanation_text`, `step_field_explanation`, `step_recall_field`, `rubric_criterion`을 읽어 돌려주게 한다 (contracts/openapi-delta.yaml `/scenario-versions/{id}`, FR-227·253·267, R2-2·5·6)
- [X] T030 [US2] [API] `backend/src/modules/m06-authoring/authoring.router.ts`를 고친다. T029 이후 (FR-227·253·267·283, R2-2·5·6·8, P2-R3·R12)
  - `POST /scenario-versions/:id/compose`가 2차 필드를 저장한다. 해설·기준 요약은 연결 조문 번호를 서비스에서 먼저 검사해 400과 사유를 준다. 트리거가 2차 방어선이다
  - `findings`에 `EXPL_UNLINKED`·`NO_TARGET`·`NO_EXPLANATION`을 더한다
  - `BACKWARD` 문구의 '종단'을 '마지막 단계'로 바꾼다
- [X] T031 [US2] [API] `backend/src/modules/m08-practice/practice.router.ts`를 고친다. `GET /runs/:id`에 `missions[].targetRecordNo`·`targetNotice`, `steps[].recall`(대상 레코드의 `v_loaded_value` 변환 값만)을 더한다. `POST /runs/:id/attempts`는 `recordNo`를 `step_attempt.record_no`에 기록하고, 대상과 다르면 T023의 '차이' 앞 시스템 문구를 붙이도록 넘긴다 (FR-251·252·254·255, R2-5, RG-21)
- [X] T032 [US2] [FE] `frontend/src/pages/S4Practice.vue`의 입력 폼 단계를 고친다. 진입·이어 하기 때 `recIdx`를 `targetRecordNo`에 맞추고, 문제 문장 아래 '이 단계에 필요한 정보'(recall)를 보이고, `targetNotice`가 있으면 글자로 보이고, 제출에 `recordNo`를 보낸다. T031 이후 (FR-251·252·254·255, R2-5)
- [X] T033 [US2] [FE] `frontend/src/pages/S2Authoring.vue`에 입력란과 게시 조건을 더한다. 연결 조문 번호가 없으면 저장 전 안내하고 서버 400 사유를 보인다. T030 이후 (FR-227·253·267, R2-2·5·6)
  - 입력란: 미션별 대상 레코드 번호, 단계별 기준 요약·재표시 항목(데이터셋 필드 선택), 선택지별 해설, 입력 칸별 해설, 서술 단계 평가 기준 항목(추가·삭제·순서)
  - 게시 조건 목록: `EXPL_UNLINKED`·`NO_TARGET`·`NO_EXPLANATION`
- [X] T034 [US2] [DB] `backend/seeds/scenarios.ts`에 2차 시드 판을 추가한다(**새 판**, 기존 판 불변). 대상 레코드 #3(가상인물 03, 입사일 11-10), 2단계 재표시 '입사일', PAY-3.1을 인용한 선택지·칸 해설과 기준 요약, 서술 단계 평가 기준 항목(예: "초과분 5만 원 과세 합산 근거 조문")을 넣는다. 시험용 문구임을 표시한다(헌장 IV). `backend/seeds/index.ts`에 기존 데이터를 지우지 않고 이 판만 넣는 진입점 `--only phase2`를 함께 만든다(T071이 쓴다). T030 이후 (FR-223·251·266, R2-2·5·6)

**Checkpoint**: quickstart 수동 5·6·14·15와 T028이 통과한다. 2차 이전 판은 1차처럼 동작한다(Edge Cases, RG-08·15).

---

## Phase 5: User Story 3 - 신입사원이 채점 결과에서 수료 기준 대비 위치와 부족한 점을 안다 (Priority: P2)

**Goal**: 결과 화면 상단에 기준 대비 득점률과 충족·미달·판정 전을 보이고, 서술 감점 사유에 빠진 기준 항목을 적는다.

**Independent Test**: 객관 30/40·서술 감점 결과에서 상단 문장과 빠진 항목 목록을 확인한다(quickstart 수동 10, C2-07).

### Tests for User Story 3 ⚠️

- [X] T035 [P] [US3] [API] `backend/tests/contract/phase2_grading.test.ts`를 만든다 (FR-261~266·268, R2-6, RG-11·12·13)
  - C2-07: `criteria.pct` = `completion_criteria` 현재 값, 30/40 → `unmet`, 32/40 → `met`, 미채점·보류·이의 대기 → `pending`·사유
  - 미션이 여럿이면 `rate.scenario` = 수료 판정 값
  - `missingCriteria`는 그 단계 항목만, 다른 단계 항목이 오면 G7
  - 모범 답안 원문 없음

### Implementation for User Story 3

- [X] T036 [US3] [API] `backend/src/adapters/llm/index.ts`의 `evaluateNarrative`를 고친다. payload에 항목 목록을 받고 결과에 `missingItems: number[]`를 더한다. 시험용 AI는 모범 답안 토큰이 빠진 항목 번호를 결정적으로 고른다 (FR-266, R2-6, P2-R9)
- [X] T037 [US3] [API] `backend/src/modules/m10-grading/grading.service.ts`의 `gradeRun`을 고친다. T036 이후 (FR-266, R2-6, RG-10, 헌장 I·IV)
  - 서술 평가 payload에 `rubric_criterion` 목록을 넣는다
  - `missingItems`가 그 단계 항목인지 검증하고, 아니면 G7
  - `grading_missing_criterion`에 기록한다
  - `deduction_reason`은 "빠진 기준: … (조문코드)"로, 항목이 없는 판은 "이 판은 평가 기준이 항목으로 나뉘어 있지 않습니다"를 덧붙인다
- [X] T038 [US3] [API] `backend/src/modules/m10-grading/grading.service.ts`의 `gradingView`와 `grading.router.ts` `GET /mission-gradings/:id`를 고친다. 응답에 아래를 더하고 모범 답안은 넣지 않는다. T037 이후 (FR-261~265·268, R2-6, P2-R8, RG-11·13)
  - `criteria`: 현재 `completion_criteria`
  - `rate`: `mission`, `v_run_objective_rate`의 `scenario`, `scenarioComplete`, `verdict`, `pendingReason`
  - `lines[].missingCriteria`, `criteriaItemized`
- [X] T039 [US3] [API] `backend/src/modules/m10-grading/grading.router.ts`의 `POST /grading-lines/:id/resolution`이 선택적 `missingCriterionIds`를 받아 `resolution_missing_criterion`에 기록하게 한다. 그 단계 항목이 아니면 400이고, 사유 필수·선착순 규칙은 1차 그대로다 (FR-266, R2-6, RG-14)
- [X] T040 [US3] [FE] `frontend/src/pages/S5AGradingResult.vue`를 고친다. T038 이후 (FR-261~266, R2-6)
  - 타일 위에 "수료 기준 {criteria.pct}% 대비 현재 객관 득점률 {rate}% · 충족/미달/판정 전"을 둔다. 숫자는 서버 값만 쓴다
  - '최종 수료는 과정 전체 판정으로 정합니다'와 서술 제외 안내, 미션이 여럿이면 시나리오 득점률을 보인다
  - 감점 사유 칸에 빠진 기준 항목 목록과 항목 미구분 안내를 보인다
- [X] T041 [P] [US3] [FE] `frontend/src/pages/E1ExpertDetail.vue`에 서술 확정 때 빠진 기준 항목을 고르는 선택(선택 사항, 복수)을 더한다. T039 이후 (FR-266, R2-6)

**Checkpoint**: quickstart 수동 10과 C2-07이 통과한다. HR 수료 판정 결과는 2차 전후로 같다(RG-13, T012 Q3).

---

## Phase 6: User Story 4 - 신입사원이 입력 폼을 실수 없이 채운다 (Priority: P2)

**Goal**: 오류가 칸을 밀지 않고, 숫자·날짜 입력이 편하며, 오류는 시도 뒤에만 오류 모양으로 보이고, 문구가 바로잡힌다.

**Independent Test**: quickstart 수동 7~9와 E2-02·E2-03.

### Tests for User Story 4 ⚠️

- [X] T042 [P] [US4] [FE] `frontend/tests/e2e/phase2_form.spec.ts`를 만든다 (FR-271~274·281·282·284, R2-7·8) — 구현: `frontend/tests/e2e/phase2_form.spec.ts`
  - E2-02: 오류 표시 전후 다른 칸 `boundingBox` 변화 0, 숫자 칸에 쉼표·문자·붙여넣기를 걸러 냄, 날짜 칸 `type=date`
  - E2-03: 분기 단계 첫 진입 시 오류 모양 0건, 선택 없이 제출하면 오류 모양과 선택지 초점
  - 마지막 단계 뒤 안내 문구
- [X] T043 [P] [US4] [API] `backend/tests/lint/boundaries.ts`에 금지어 검사를 더한다. `backend/src`·`frontend/src`의 사용자 노출 문자열 리터럴(주석 제외)에 '종단'이 있으면 실패한다 (FR-202·283, R2-8, P2-R12)

### Implementation for User Story 4

- [X] T044 [P] [US4] [COMP] `frontend/src/clone/CloneFrame.vue`를 고친다. `rules.ts`와 서버 `validation.service.ts`·오류 원문은 바꾸지 않는다 (FR-271~275, R2-7, P2-R10, RG-06)
  - 칸마다 고정 높이 오류 줄을 두고, 내용이 있을 때만 `role="alert"`
  - `field_type='number'`: `beforeinput`·`input`·`paste`에서 숫자 외 글자(규칙에 따라 `-`·`.` 허용)를 거르고 "숫자만 입력할 수 있습니다"를 안내하며, 범위 검사를 입력 중에도 돌린다
  - `field_type='date'`: `type="date"`
- [X] T045 [P] [US4] [COMP] `frontend/src/components/ReasonButton.vue`에 `attempted` 상태와 `focusTarget` prop을 더한다. 시도 전에는 중립 안내 모양, aria-disabled 상태에서 누르면 오류 모양과 원인 위치 초점 이동이며, `aria-describedby`는 유지한다 (FR-281·282, R2-8, P2-R11, RG-19)
- [X] T046 [US4] [FE] `frontend/src/pages/S4Practice.vue`의 사유·문구를 고친다. T045 이후 (FR-202·281~284, R2-8)
  - 단계 전환 때 `attempted`를 초기화한다
  - 선택지·질문 칸에 `focusTarget`을 연결한다
  - 최종 제출 사유를 "마지막 단계까지 모두 제출해야 합니다"로 바꾼다
  - 제출 뒤 안내 `msg`가 마지막 단계에서 "최종 제출로 채점을 받으세요"이다
- [X] T047 [P] [US4] [API] `backend/src/modules/m08-practice/practice.router.ts`의 최종 제출 거부 문구(주석 포함)를 "마지막 단계까지 모두 제출해야 최종 제출할 수 있습니다"로 바꾼다. T043 검사가 통과해야 한다 (FR-202·283, R2-8)

**Checkpoint**: quickstart 수동 7~9, E2-02·03, 금지어 검사가 통과한다. 1차 quickstart 3번(G4 원문 오류·제출 비활성)이 그대로다(RG-06·19).

---

## Phase 7: User Story 5 - 처음 온 사용자가 첫 화면에서 바로 시작한다 (Priority: P2)

**Goal**: 시작 버튼이 바로 로그인 창을 열고, 첫 화면은 쉬운 순서로 보이며, 내부 정보는 접혀 있다.

**Independent Test**: quickstart 수동 1과 E2-01(로컬·도메인).

### Tests for User Story 5 ⚠️

- [X] T048 [P] [US5] [FE] `frontend/tests/e2e/phase2_entry.spec.ts`를 만든다. E2-01(시작 버튼 → 로그인 창, 초점 이동·복귀)을 `BASE_URL` 로컬과 `https://p14.sumzip.com` 둘 다로 돌린다. 펼치기 전 G0~G9·UC·FR·RBAC 텍스트 0건, 잠금 사유 존재도 확인한다. **먼저 배포 서비스에서 실패(재현)를 확인한다** (FR-291~294, R2-9, P2-R13)

### Implementation for User Story 5

- [X] T049 [US5] [FE] 시작 버튼 장애 원인을 확정한다. T048이 배포 서비스에서 재현되는지 보고, 세 가지를 차례로 확인해 원인을 `research.md` P2-R13에 기록한다. T048 이후 (FR-291, R2-9) — 결과: 원인 (a) Vite 캐시 손상, research P2-R13 기록
  - (a) pm2 `p14-frontend`가 최신 소스를 서빙하는지
  - (b) 여는 클릭이 `LoginDialog` scrim `@click.self`로 이어지는지
  - (c) 라우터 가드의 `loginOpen` 처리와 충돌하는지
- [X] T050 [US5] [FE] `frontend/src/stores/session.ts`에 `openLogin(trigger?: HTMLElement)`를 만들고, `frontend/src/App.vue` 오른쪽 위 버튼과 `frontend/src/pages/D0Dashboard.vue` 시작 버튼이 모두 쓰게 한다. `frontend/src/components/LoginDialog.vue`는 열릴 때 창 안으로 초점을 옮기고, 닫힐 때 trigger로 복귀시키며, T049 원인을 고친다. T049 이후 (FR-291, R2-9, RG-22)
- [X] T051 [US5] [FE] `frontend/src/pages/D0Dashboard.vue`의 로그인 전 영역을 재구성한다. '무엇을 연습하나요' → '어떻게 시작하나요' 순서로 쉬운 말을 쓴다. 기능 단계 번호·UC·게이트·RBAC 표는 `<details>` '자세히 보기'(기본 접힘)에 넣고, 기능별 잠금 사유는 접지 않는다. 로그인 후 영역은 그대로다. T050 이후 (FR-292~294, R2-9, RG-23)

**Checkpoint**: E2-01이 로컬과 도메인에서 통과한다. 1차 quickstart 1·2번이 그대로다(RG-22·23).

---

## Phase 8: User Story 6 - 관리자·IT 담당자만 시험용 AI 응답 모드를 쓴다 (Priority: P2)

**Goal**: 신입사원에게는 메뉴도 서버 반영도 없고, 시험 환경의 관리자·IT만 메뉴를 쓰며, 시험 실습은 표시되고 집계에서 빠진다.

**Independent Test**: quickstart 수동 11~13, C2-01, V2-05.

### Tests for User Story 6 ⚠️

- [X] T052 [P] [US6] [API] `backend/tests/contract/phase2_testmode.test.ts`를 만든다 (FR-211~215, R2-1, SC-206, RG-16·17)
  - C2-01: 신입사원 역할의 `llmMode`를 제출·질문·최종 제출 3경로에서 무시
  - admin·it 시험 실습은 `test_mode=TRUE`, `assignment_id` NULL
  - 시험 실습이 전문가 큐·관리자 채점·HR KPI·수료 판정에 없음
  - 모든 응답 모드에서 판정·점수가 같다(FR-215)

### Implementation for User Story 6

- [X] T053 [US6] [API] `backend/src/modules/m08-practice/practice.router.ts`를 고친다. T017 이후 (FR-211~214, R2-1, P2-R6)
  - `llmMode()`가 활성 역할의 `test.llm.mode`를 확인해 없으면 버린다(제출·최종 제출)
  - `GET /runs`는 시험 권한 역할에 배정 없이 현재 게시 판 전체를 보이고, 각 항목에 `testMode`를 단다
  - `POST /runs`는 시험 권한 역할이면 `test_mode=TRUE`
  - `GET /runs/:id`에 `canUseTestLlm`, `run.testMode`를 더한다
  - 모드를 지정한 턴은 `feedback_turn.test_llm_mode`에 기록하도록 M09에 넘긴다
- [X] T054 [US6] [API] `backend/src/modules/m09-feedback/feedback.service.ts`·추가 질문 라우터(`POST /feedback/compose`)도 같은 권한 검사로 `llmMode`를 거르고 `test_llm_mode`를 저장한다. T053 이후 (FR-212·214, R2-1)
- [X] T055 [P] [US6] [API] `backend/src/modules/m13-evidence/dashboard.router.ts`의 권한표가 `effectivePermissions`를 쓰고, 시험 환경 한정 권한에 "시험 환경 한정" 표시를 붙이게 한다. `evidence.router.ts` 등 `practice_run`을 직접 세는 집계 쿼리를 찾아 `test_mode = FALSE`를 넣는다(뷰는 T009에서 처리) (FR-214, R2-1) — 권한표 시험 환경 표시 완료. 집계는 뷰(T009)에서 제외되어 `evidence.router.ts` 직접 쿼리 변경 없음
- [X] T056 [US6] [FE] `frontend/src/pages/S4Practice.vue`의 시험 메뉴를 `d.canUseTestLlm`일 때만 렌더링하고, `run.testMode`면 '시험 모드' 배지를 단다. `frontend/src/pages/PracticeList.vue`·`S5AGradingResult.vue`·`GradingList.vue`에도 시험 실습·결과에 '시험 모드' 배지를 단다. T053 이후 (FR-211·214, R2-1)

**Checkpoint**: quickstart 수동 11~13, C2-01, V2-05가 통과한다. 운영 설정(`TEST_LLM_ENABLED` 끔)에서 어떤 역할에도 메뉴·권한이 없다.

---

## Phase 9: User Story 7 - 보조기기·좁은 화면 사용자도 선택지와 조문을 쓴다 (Priority: P3)

**Goal**: 선택지가 문구로 읽히고, 조문 패널의 '닫기'가 늘 보이며, 닫으면 초점이 돌아온다.

**Independent Test**: quickstart 수동 16과 E2-04.

### Tests for User Story 7 ⚠️

- [X] T057 [P] [US7] [FE] `frontend/tests/e2e/phase2_a11y.spec.ts`를 만든다. E2-04: `getByRole('radio', { name: '일할 계산 적용' })`로 선택한다. `setViewportSize`로 SD_05의 가장 좁은 구간과 그보다 좁은 폭에서 조문 패널 '닫기'의 boundingBox가 뷰포트 안에 있는지 확인한다. 끝까지 스크롤해도 같아야 하고, Esc 뒤 초점이 근거 칩으로 돌아와야 한다 (FR-301~303, R2-10) — 구현: `phase2_form.spec.ts` 의 좁은 화면 시험에 포함

### Implementation for User Story 7

- [X] T058 [P] [US7] [FE] `frontend/src/pages/S4Practice.vue`의 분기 선택지를 `<input type="radio" :id="'ch-'+c.choice_id">` + `<label :for>`로 명시 연결하고, 선택지 문구 전체를 label 안에 둔다 (FR-301, R2-10, P2-R14)
- [X] T059 [P] [US7] [COMP] `frontend/src/components/ClauseDrawer.vue`를 고친다. 머리글은 `position: sticky; top: 0`, 패널 너비는 `min(100vw, 기존 너비)`, 본문만 스크롤한다. `close` 때 열었던 요소로 초점을 돌린다. `frontend/src/components/CiteChip.vue`는 `open` 이벤트에 trigger 요소를 넘긴다 (FR-302·303, R2-10, RG-03)
- [ ] T060 [US7] [공통] VoiceOver(macOS)와 가능하면 NVDA로 분기 선택지·조문 패널을 수동 점검하고 결과를 `checklists/a11y-phase2.md`에 기록한다. T058·T059 이후 (FR-301·302, R2-10, SC-209) — **미완료**: 이 환경에서 스크린리더를 실행하지 못함. e2e 접근성 트리로만 확인

**Checkpoint**: E2-04와 수동 점검이 통과한다.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [X] T061 [P] [공통] 1차 명세 개정을 반영한다. `specs/001-digital-sasu-onboarding/spec.md`에 2차 개정 메모를 단다. `contracts/openapi.yaml`·`ui-routes.md`에는 2차 변경분 링크를 둔다 (spec.md Assumptions '1차 명세 개정 대상', R2-2·5·6·7·8·1)
  - FR-046: 입력 편의 예외
  - FR-042: 사유 표시 시도 전·후
  - FR-022·023: 저작 필드·게시 조건 3종
  - FR-002: 시험 환경 권한
- [X] T062 [P] [공통] `design/2차 요구사항.md`의 '결정이 필요한 사항' 표를 Clarifications 2026-11-30과 계획 결정(서술 단계 '제출함', 전문가 해설 표시 규칙)으로 갱신한다 (R2-1·2·4·5·7)
- [X] T063 [P] [API] `backend/tests/lint/boundaries.ts`의 쓰기 소유 표에 2차 항목(data-model.md §5)을 더하고 `npm run lint:boundaries`를 통과시킨다 (data-model.md §5, 1차 SD_04)
- [ ] T064 [P] [FE] `frontend/tests/unit/forbidden_ui.test.ts`를 확장한다. S4의 질문 턴 영역에 "기준에 맞게 처리했습니다"가 없는지, 신입사원 경로 템플릿에 `canUseTestLlm` 조건 없는 시험 메뉴가 없는지 정적 검사한다 (FR-211·231, R2-1·3) — **미완료**: 금지 문구는 e2e·계약 시험에서 확인했으나 정적 검사 확장은 하지 않음
- [ ] T065 [P] [API] `backend/tests/contract/phase2_no_raw_values.test.ts`를 만든다. 재표시(recall)·계산 과정·'내 답'·덤프 파일에 시드 원본 표식 값이 없는지 검색한다 (FR-252, R2-5, RG-21, 헌장 III) — **미완료**: 재표시 값이 변환 값(v_loaded_value)만 쓰는 것은 코드로 확인, 전수 검색 시험은 만들지 않음
- [X] T066 [P] [API] `backend/tests/unit/config_numbers.test.ts`에 2차 확인을 더한다. 결과 화면 기준값이 `completion_criteria`에서만 오고 프런트엔드·백엔드에 80이 하드코딩되지 않았는지 검사한다 (FR-262, R2-6, 헌장 IV)

---

## Phase 11: 배포 (p14.sumzip.com)

**Purpose**: 운영 중인 서비스에 2차를 적용한다. 대상 DB는 research P2-R15의 확인에 따른다.

- [X] T067 [공통] 배포 DB를 확인한다. 현재 운영 DB(`.env`, :13314)에 적용할지 팀 DB `ABC9pioneer14`로 옮길지 소유자에게 받는다. 팀 DB이면 1차 T127(사전 점검)과 data-model.md §4.3을 먼저 수행한다. 확인 전에는 팀 DB에 쓰지 않는다 (P2-R15)
- [X] T068 [DB] 운영 DB 백업과 적용 전 스냅숏을 남긴다. `pm2 stop p14-backend p14-frontend` → `mariadb-dump`(Homebrew 경로, data-model.md §4.2 명령) → `snapshot.ts --out backups/pre-002.json`. 덤프 파일 크기와 생성 시각을 기록한다. T012·T067 이후 (data-model.md §4.2)
- [X] T069 [DB] `cd backend && npm run migrate`로 010~013을 적용하고 `snapshot.ts --compare backups/pre-002.json`으로 Q2~Q6을 확인한다. 하나라도 실패하면 앱을 다시 띄우지 말고 data-model.md §4.2-7 되돌리기 절차를 따른다. T068 이후 (data-model.md §4.2)
- [X] T070 [INFRA] 프런트엔드·백엔드를 최신 소스로 다시 띄운다(`./check_project.sh restart`). pm2 `p14-frontend`가 새 빌드를 서빙하는지 확인한다(T049 (a) 재발 방지). T069 이후 (FR-291, R2-9)
- [X] T071 [DB] 2차 시드 판(T034)을 운영 DB에 추가한다. `./check_project.sh seed`(전체 재생성, `--reset`)는 **쓰지 않는다**. 새 판만 넣는 시드 진입점(`npm run seed -- --only phase2`)을 T034에서 함께 만들어 쓴다. T070 이후 (FR-251·266, R2-5·6, data-model.md §4.1)

---

## Phase 12: 최종 점검 — 1차 기능 회귀와 p14.sumzip.com 접속 확인

**Purpose**: 사용자 지시에 따른 마지막 작업. 2차 변경이 1차 기능을 깨지 않았는지(RG-01~24) 확인하고, 도메인 접속을 확인한다.

- [X] T072 [P] [공통] 자동 회귀를 실행한다. 결과를 `checklists/regression-phase2.md`에 기록한다. T071 이후 (RG-01~24, SC-210)
  - `cd backend && npm run test:schema && npm run test:contract && npm run test:unit && npm run lint:boundaries`
  - `cd frontend && npm run test:unit && npm run test:e2e`
- [X] T073 [공통] 2차 quickstart 수동 시나리오 1~16을 운영 서비스에서 실행하고 결과를 기록한다 (spec.md US1~US7, R2-1~R2-10)
- [X] T074 [공통] **1차 기능 회귀 점검**: 1차 quickstart 수동 시나리오 1~24를 다시 실행해 T006 기준선과 비교한다. 다르게 나온 항목은 RG 번호와 함께 기록하고, 의도된 2차 변경(예: 4번의 세 줄 표시, 3번의 오류 표시 시점)인지 회귀인지 판정한다. 회귀가 하나라도 있으면 배포 완료로 보지 않는다. T072·T073 이후 (RG-01~RG-24, SC-210)
- [X] T075 [공통] **p14.sumzip.com 접속 확인**: 결과(시각, 응답 코드, 실패 항목)를 `checklists/regression-phase2.md`에 남긴다. T074 이후 (FR-291, R2-9, RG-22, 1차 T129)
  - `./check_project.sh status`와 `./check_project.sh verify`가 로컬(:9514)과 `https://p14.sumzip.com` 양쪽에서 통과한다(역할별 로그인·RBAC·실습→채점 흐름)
  - 브라우저로 `https://p14.sumzip.com`에 접속해 HTTPS 인증서가 유효하고, 첫 화면 '로그인하고 시작하기'가 로그인 창을 연다(T048 E2-01 도메인 실행)
  - `GET https://p14.sumzip.com/api/v1/me`가 비로그인 401
  - 시험용 인증·AI가 켜진 배포이면 Nginx 접근 제한이 걸려 있다(1차 research R7)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 의존 없음. T001은 사용자 확인이 필요하다
- **Foundational (Phase 2)**: Setup 이후. **모든 스토리를 막는다**
  - T007 → T008 → T009 → T010 (마이그레이션 번호 순서) → T011, T012
  - T014 → T015, T016 → T017 → T018
- **US1 (Phase 3)**: Foundational 이후. 🎯 MVP
- **US2 (Phase 4)**: Foundational 이후. T031의 대상 불일치 문구는 US1의 T023과 맞물린다(T023 먼저 또는 함께)
- **US3 (Phase 5)**: Foundational 이후. 시드 판(T034)이 있으면 수동 시험이 쉽지만 계약 시험은 자체 픽스처로 독립이다
- **US4 (Phase 6)**: Foundational 이후. S4 파일을 US1·US2와 함께 고치므로 T046은 T026·T027·T032 뒤에 한다
- **US5 (Phase 7)**: Setup(T005) 이후 바로 가능. 백엔드 의존 없음
- **US6 (Phase 8)**: Foundational(T016·T017, T009 뷰) 이후. T056은 S4를 고치므로 T046 뒤에 한다
- **US7 (Phase 9)**: Setup 이후 가능. T058은 S4를 고치므로 T056 뒤에 한다
- **Polish (Phase 10)**: 원하는 스토리가 끝난 뒤
- **배포 (Phase 11)**: Phase 2~10 완료 뒤. T067 확인 필수
- **최종 점검 (Phase 12)**: 배포 뒤. **마지막 작업은 T075(p14.sumzip.com 접속 확인)**

### 같은 파일을 고치는 작업 (순서 지킴, 병렬 금지)

| 파일 | 작업 순서 |
|---|---|
| `frontend/src/pages/S4Practice.vue` | T026 → T027 → T032 → T046 → T056 → T058 |
| `backend/src/modules/m08-practice/practice.router.ts` | T015 → T031 → T047 → T053 |
| `backend/src/modules/m09-feedback/feedback.service.ts` | T014 → T023 → T054 |
| `backend/src/modules/m10-grading/grading.service.ts` | T014 → T037 → T038 |
| `backend/src/adapters/llm/index.ts` | T021 → T036 |
| `backend/tests/lint/boundaries.ts` | T043 → T063 |
| `frontend/src/pages/S5AGradingResult.vue` | T040 → T056 |
| `frontend/src/pages/D0Dashboard.vue` | T050 → T051 |

### Within Each Story

- 시험을 먼저 쓰고 실패를 확인한다 → 백엔드 서비스 → 라우터 → 화면
- 차단·검증은 서비스와 DB 트리거 양쪽에서 강제한다(헌장 II)
- 스토리마다 Checkpoint에서 관련 1차 시나리오를 함께 돌린다

## Parallel Opportunities

- Setup: T002~T005
- Foundational: T011과 T013·T018(시험 작성), T014와 T016(다른 파일)
- 스토리 간: US1(백엔드 M09) · US3(M10) · US5(프런트 D0) · US7(ClauseDrawer)은 파일이 겹치지 않아 병렬 가능. 단 S4를 고치는 작업은 위 순서표를 따른다
- 각 스토리의 시험 작업(`[P]`)

### Parallel Example: User Story 1

```text
# 시험 2개를 함께:
Task: "T019 backend/tests/unit/feedback_lines.test.ts"
Task: "T020 backend/tests/contract/phase2_feedback.test.ts"

# 서로 다른 파일의 구현을 함께:
Task: "T021 backend/src/adapters/llm/index.ts"
Task: "T022 backend/src/modules/m14-llm-gateway/gateway.service.ts"
Task: "T024 frontend/src/components/ProgressRail.vue"
Task: "T025 frontend/src/api/labels.ts"
```

### Parallel Example: P2 스토리 묶음

```text
Task: "T036~T038 M10 채점 (US3)"
Task: "T044 CloneFrame.vue, T045 ReasonButton.vue (US4)"
Task: "T048~T051 첫 화면 (US5)"
Task: "T059 ClauseDrawer.vue (US7)"
```

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 → Phase 2 (보존 리허설 T012까지)
2. Phase 3 US1: R2-2·3·4 (오답 이유·질문 버그·진행 표시)
3. **멈추고 검증**: quickstart 수동 2~4, C2-02~06, 1차 quickstart 4번
4. 필요하면 이 시점에 Phase 11·12 절차로 먼저 배포한다. 마이그레이션 010~013은 Phase 2에 다 들어가 있고, 비어 있는 2차 컬럼은 1차 동작이므로 안전하다

### Incremental Delivery

1. Foundational → US1(MVP) → US2(P1 완료, 배포 후보)
2. US3 → US4 → US5 → US6(P2)
3. US7(P3) → Polish
4. 배포(Phase 11) → 최종 점검(Phase 12: 1차 회귀 T074, 접속 확인 T075)

## Notes

- 기존 코드·테이블을 고쳐 쓴다. 새 API 경로·화면 경로는 없다(plan.md)
- 마이그레이션은 추가만 한다. 기존 데이터 `UPDATE`가 없고, 게시 판은 트리거로 보호된다(data-model.md §4.1)
- `./check_project.sh seed`는 기존 데이터를 지우므로 2차 배포에서 쓰지 않는다(T071)
- 접속 정보·비밀 값은 `.env`에만 두고 작업 기록·문서에 쓰지 않는다
- 커밋은 사용자가 요청할 때 작업 또는 논리적 묶음 단위로 한다
