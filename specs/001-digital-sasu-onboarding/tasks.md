---

description: "디지털 사수 온보딩 시뮬레이터 구현 작업 목록"
---

# Tasks: 디지털 사수 온보딩 시뮬레이터 (가칭)

**Input**: `/specs/001-digital-sasu-onboarding/`의 plan.md, spec.md, data-model.md, research.md, contracts/openapi.yaml, contracts/ui-routes.md, quickstart.md, `design/ddbm_ddl.sql`

**Prerequisites**: plan.md, spec.md (모두 있음)

**Tests**: 포함한다. plan.md가 Vitest·Supertest·Playwright·일회용 MariaDB를 지정했고, SC-002가 게이트 10개 전수 시험(원칙 II)을, data-model.md가 V01~V36과 F1~F6 재현 시험을 요구한다.

**Organization**: 사용자 스토리별로 묶는다. 구현 순서는 plan.md를 따른다: 공통 기반 → US3·US2 → US1 → US4 → US7 → US5 → US6.

**추가 반영**: FR-026(클론 정의의 판 귀속), FR-051(연결 조문 인용 제약), FR-067(본인 이력 조회), SC-017(응답 시간 중앙값)은 T143~T146과 T063·T083 수정에 반영했다.

**Clarifications 반영 (2026-11-18)**: spec.md의 Session 2026-11-18(전문가 공유 큐·선착순 확정, 다중 역할·역할 전환, 3영업일 지연, 영업일·공휴일, 무동작 로그아웃, 보안 담당자 역할, 전문가-직무 지정, 실습 1개·중단, 판 변경 시 이어하기, 보존 3년)을 기존 작업의 수정과 새 작업(T130~T146)으로 반영했다. 새 작업의 ID는 추가 순서이며 실행 순서는 소속 Phase와 아래 의존을 따른다. plan.md·data-model.md·openapi.yaml은 이 명확화 전 버전이므로 T130에서 먼저 동기화한다.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 다른 파일, 미완료 작업에 대한 의존 없음 → 병렬 가능
- **[Story]**: US1~US7
- **[영역]**: DB, API, AUTH, FE, COMP, INFRA, 공통. 아래 '스킬 영역별 작업 분할' 참조
- 헌장 원칙 I(근거 조문), II(게이트 우회 금지), III(원본 민감 값 미저장), IV(수치 출처)는 모든 작업에 적용된다.

## 스킬 영역별 작업 분할

Intent-Tasks.md의 스킬 영역으로 작업을 나눠 각 작업 앞에 `[영역]` 태그를 붙였다. 영역이 같은 작업은 한 사람(또는 한 스킬 호출)이 묶어서 처리해도 된다. 스토리와 Phase 순서, 의존은 아래 Dependencies가 우선한다.

| 태그 | Intent-Tasks 스킬 | 담당 범위 | 작업 수 |
|---|---|---|---|
| `[DB]` | Database Design | 마이그레이션, 뷰·트리거, 스키마 시험, 시드 | 22 |
| `[API]` | API Development | Express 모듈 서비스·라우터, 계약 시험 | 73 |
| `[AUTH]` | Authentication | SSO·시험용 인증 어댑터, 세션, 역할·전환, 무동작 만료 | 8 |
| `[FE]` | Frontend Design | 화면(pages), 스타일 토큰, e2e 시험, 화면 로직 | 28 |
| `[COMP]` | Component Architecture | C1~C6 공통 컴포넌트, 클론 프레임, 역할 전환 컴포넌트 | 3 |
| `[INFRA]` | (해당 스킬 없음) | 프로젝트 초기화, 린트, Docker·Nginx·CI | 8 |
| `[공통]` | (해당 스킬 없음) | 문서 동기화, 접근성 점검, 수동 시나리오, 배포 확인 | 4 |

**사용하지 않은 스킬 영역**
- **Responsive Layout**: A25에 따라 데스크톱 우선이고 모바일 최적화는 범위 밖이라 전용 작업이 없다. 지원 범위가 바뀌면 `[FE]` 작업에서 분리한다.
- **Animation & UX**: 요구사항에 애니메이션이 없고 토스트처럼 사라지는 알림은 금지(FR-041)라 전용 작업이 없다.
- **Vue DevTools**: 구현 중 디버깅 도구이므로 작업으로 만들지 않는다. 화면 작업 중 상태·이벤트 확인에 쓴다.

**영역별 작업 번호**

| 태그 | 작업 |
|---|---|
| `[DB]` | T009, T010, T011, T012, T013, T014, T015, T016, T017, T018, T038, T135, T143, T048, T058, T060, T070, T074, T098, T104, T112, T127 |
| `[API]` | T019, T020, T021, T022, T024, T025, T027, T028, T029, T030, T031, T032, T037, T131, T132, T146, T047, T049, T138, T050, T051, T052, T053, T054, T055, T059, T061, T062, T063, T064, T065, T066, T067, T071, T072, T073, T075, T076, T077, T078, T079, T080, T081, T082, T083, T088, T089, T090, T091, T092, T093, T097, T141, T142, T099, T100, T103, T105, T106, T107, T110, T111, T113, T114, T115, T116, T119, T120, T121, T122, T125, T139, T140 |
| `[AUTH]` | T023, T026, T033, T034, T035, T036, T133, T134 |
| `[FE]` | T039, T040, T042, T043, T044, T045, T144, T145, T137, T046, T056, T057, T068, T069, T085, T086, T087, T094, T095, T096, T101, T102, T108, T109, T117, T118, T124, T126 |
| `[COMP]` | T041, T136, T084 |
| `[INFRA]` | T001, T002, T003, T004, T005, T006, T007, T008 |
| `[공통]` | T130, T123, T128, T129 |

## 구현 진행 현황 (2026-11-20)

도메인 `p14.sumzip.com`(호스트 nginx → 이 PC의 9514), 프런트엔드 9514(Vite, `/api/v1` → 백엔드 프록시), 백엔드 9534, 프로젝트 전용 MariaDB 12.0(:13314). 시작·중지·재시작·점검은 `./check_project.sh {start|stop|restart|status|verify|seed|logs}`. `verify`는 로컬과 `https://p14.sumzip.com` 양쪽에서 역할별 로그인·RBAC 거부/허용·실습→채점·전문가·관리자·IT 흐름 30개 항목을 점검한다(2026-11-20 통과).

**구현됨**: US1~US7 전체 API와 화면(S0~S6, E1, R1, A1, H1, D0 대시보드, 우측 상단 로그인 L1, 역할 전환), RBAC(역할 6종·권한 19종, 활성 역할 1개 기준), 게이트 G0~G9, 시험용 인증·AI·수료증 어댑터, 보존 기간 비식별화 작업(T139), 모듈 경계 정적 검사(T025, `npm run lint:boundaries`), 단위·계약 시험 일부(T037, T124, T125, T132), 시드(사용자 39·시나리오 10·실습 40·채점 40 등).

**남은 작업 (체크 안 된 항목)**: DB가 필요한 스키마·계약 시험 묶음(T016~T018, T036, T047~T049, T059~T061, T071~T074, T088~T089, T097~T098, T103~T104, T110~T112, T119~T122, T134~T135, T138, T140~T143, T146)과 Playwright e2e(T046, T057, T069, T087, T096, T102, T109, T118), 접근성 전수 점검(T123), 팀 DB 사전 점검(T127), quickstart 수동 시나리오 1~24 기록(T128), 운영 배포 시 Nginx 접근 제한 확인(T129).

## Path Conventions

웹 애플리케이션: `backend/src/modules/mNN-*/`, `backend/migrations/`, `backend/tests/{schema,contract,unit}/`, `frontend/src/`, `frontend/tests/e2e/`, `deploy/`. 경로는 plan.md Project Structure를 따른다.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 [INFRA] plan.md 구조대로 `backend/`, `frontend/`, `deploy/` 디렉터리와 모듈 폴더 m01~m14, `backend/src/platform`, `backend/src/adapters`, `backend/tests/{schema,contract,unit}`를 만든다
- [X] T002 [INFRA] `backend/package.json`, `backend/tsconfig.json`을 만든다 (TypeScript 5.x, Node 20, Express 4, mysql2 3, Vitest, Supertest. ORM 없음) 그리고 `.nvmrc`에 Node 20을 적는다
- [X] T003 [P] [INFRA] `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`을 만든다 (Vue 3.4+, Vite 5, Pinia 2, Vue Router, Playwright). 개발 포트 9514
- [X] T004 [P] [INFRA] ESLint·Prettier 설정을 `backend/`와 `frontend/`에 추가한다
- [X] T005 [P] [INFRA] `.env.example`을 만든다. 키 이름만 두고 값은 비운다 (DB 접속, 포트 9534, 시험용 인증·시험용 AI 스위치, 원본 파일 크기 상한은 비워 두어 반입 기능이 꺼지게 한다)
- [X] T006 [P] [INFRA] 일회용 MariaDB 컨테이너용 `deploy/compose.test.yml`을 만든다 (quickstart.md 준비 절차)
- [X] T007 [P] [INFRA] `deploy/Dockerfile.backend`, `deploy/Dockerfile.frontend`, `deploy/compose.yml`, `deploy/nginx.conf`를 만든다 (HTTPS 프록시, 프런트 9514, 백엔드 9534, `/api/v1` 프록시)
- [X] T008 [P] [INFRA] `.gitlab-ci.yml`을 만든다 (lint, lint:boundaries, test:schema, test:contract, e2e, 빌드)

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: 이 단계가 끝나기 전에는 어떤 사용자 스토리도 시작할 수 없다.

### 마이그레이션과 스키마

- [X] T130 [공통] 설계 문서를 spec.md Session 2026-11-18에 맞춰 동기화한다. `data-model.md`(추가 테이블 `holiday`, `expert_job`, 기존 테이블 변경 `user_role` 역할 `security`, `user_role_audit.job_family`, `practice_run.status` `aborted`, `expert_resolution` 선착순 단일 행으로 "최신 행이 유효" 문구 교체, `v_judgment_target_run` 중단 제외), `contracts/openapi.yaml`(`POST /auth/switch-role`, `/holidays`, `GET /me`의 `roles`·`activeRole`, `POST /runs/{id}/abort`, 전문가 확정 409 응답에 기존 확정 결과), `contracts/ui-routes.md`(역할 전환, 보안 담당자 경로 `/admin/llm`), `plan.md`(역할·모듈 표, 수치 표에 30분·3년)를 고친다. 이후 모든 작업의 기준이다
- [X] T009 [DB] `backend/migrations/runner.ts`를 만든다. 번호 순서 적용과 `schema_migration(version, applied_at)` 기록을 한다 (R4). 대상 DB가 비어 있는지 사전 점검 옵션을 둔다
- [X] T010 [DB] `design/ddbm_ddl.sql`을 `backend/migrations/001_baseline.sql`로 옮긴다 (테이블 43, 뷰 14, 트리거 12). `design/` 원본은 고치지 않는다
- [X] T011 [DB] `backend/migrations/002_new_tables.sql`을 만든다. data-model.md의 추가 테이블 `user_role_audit`, `llm_provider_review`, `llm_transmission`, `clone_screen`, `clone_field`, `expert_resolution`, `completion_criteria`를 정의한다. 규칙(추가만 가능, 대상은 둘 중 하나, 사유 필수 등)은 컬럼 제약과 트리거로 강제한다. 명확화분으로 `holiday`(holiday_date PK, name, registered_by, registered_at)와 `expert_job`(user_id, job_family, 복합 PK, 전문가당 1개 이상은 서비스가 강제)를 추가하고, `expert_resolution`은 `line_id`와 `appeal_id` 각각 UNIQUE로 먼저 확정한 한 행만 허용한다(FR-063)
- [X] T012 [DB] `backend/migrations/003_alter_existing.sql`을 만든다. `scenario_step`(`clone_screen_key`, `situation_text`), `scenario_version.revision`, `appeal`(`step_id`, `note` 필수 + 10~500자 CHECK), `work_request`(`requested_by` NULL 허용, `requester_auth_id` 추가, 둘 중 하나 필수 CHECK), `gate_event`(`chk_ge_g7_wall` 제거), `completion_judgment`(`criteria_ref`→`criteria_id` FK, 신규 판정 필수)를 변경한다. 명확화분: `user_role.role`에 `security` 추가, `user_role_audit`에 `job_family` NULL 허용 컬럼, `infosec_review`·`llm_provider_review`에 `doc_no`(근거 문서 번호, 필수)와 `recorded_by` 없으면 추가, `practice_run.status`에 `aborted` 추가와 시나리오당 진행 중 1개 보장(생성 열 `active_key` = 진행 중일 때만 `user_id`+`scenario_id`, 아니면 NULL, UNIQUE)
- [X] T013 [DB] `backend/migrations/004_views.sql`을 만든다. `v_gate_judgment`(G4 최신 시도만, G5 최신 응답 턴만, G7 전문가 확정 없는 보류만), `v_grading_status`, `v_assignment_kpi`(재작성, 상태 상호 배타, `issue_status` 분리)를 변경하고 `v_effective_line`, `v_judgment_target_run`, `v_objective_rate`, `v_expert_queue`, `v_assignment_issue`, `v_assignment_stale`을 신설한다. `v_judgment_target_run`과 `v_objective_rate`는 `aborted` 실습을 제외하고, `v_expert_queue`는 건 발생 시각을 함께 돌려준다(지연 계산용)
- [X] T014 [DB] `backend/migrations/005_triggers.sql`을 만든다. `trg_version_bu`(끊긴 분기·종단 없음 게시 거부), `trg_assignment_bi`, `trg_resolution_bi`(배점 초과, 연결 안 된 조문, 대상 없는 확정 거부)를 만들고 `trg_step_bu/bd`, 선택지·미션·예외 케이스의 게시 판 불변을 확대한다. `trg_resolution_bi`는 확정자가 해당 실습의 실습자이거나 이의 신고자이면 거부한다(FR-002, FR-063)
- [X] T015 [P] [DB] `backend/migrations/006_seed_criteria.sql`을 만든다. 초기 수료 기준 행 `objective_rate_pct = 80`, `decided_by` 소유자, `decided_at` 2026-11-07, `source_note`를 넣는다 (원칙 IV: spec.md 수치 출처 기록)
- [ ] T016 [P] [DB] `backend/tests/schema/harness.ts`를 만든다. 일회용 DB에 마이그레이션을 적용하고 SQL 위반 거부를 단언하는 도우미다
- [ ] T017 [P] [DB] `backend/tests/schema/baseline_v01_v36.test.ts`를 만든다. 기준선 V01~V36을 이식하되 V29(G7 해제 기록 거부)와 V33은 새 규칙으로 고쳐 쓴다
- [ ] T018 [P] [DB] `backend/tests/schema/regression_f1_f6.test.ts`를 만든다. F1~F6 각각의 재현 시험이다. 변경 전 스키마에서 재현됨을 먼저 확인하고(변경 전 마이그레이션만 적용한 상태에서 실패 확인), 변경 후 통과해야 한다

### 플랫폼

- [X] T019 [API] `backend/src/platform/config.ts`를 만든다. 환경 변수만으로 설정을 읽고 출처 없는 수치는 기본값을 두지 않고 설정 필수로 둔다. 원본 파일 크기 상한이 없으면 반입 기능 꺼짐 플래그를 낸다 (원칙 IV). 무동작 로그아웃 시간 `IDLE_TIMEOUT_MIN`(30, 출처 spec FR-007)과 보존 기간 `RETENTION_YEARS`(3, 출처 spec A12)는 설정 필수 값으로 두고 기본값은 `.env.example`이 아니라 수치 출처 기록과 대조해 검증한다
- [X] T020 [P] [API] `backend/src/platform/db.ts`를 만든다. mysql2 풀과 트랜잭션 도우미, 모듈별 쓰기 소유를 위한 모듈 식별 래퍼를 둔다
- [X] T021 [P] [API] `backend/src/platform/logger.ts`를 만든다. 값 비기록 로거다. 요청·응답 본문과 입력값을 기록하지 않고 식별자·상태만 남긴다 (원칙 III, R13)
- [X] T022 [P] [API] `backend/src/platform/errors.ts`를 만든다. `contracts/openapi.yaml`의 오류 형식과 `GateBlock` 응답(409)을 구현한다
- [X] T023 [P] [AUTH] `backend/src/platform/session.ts`를 만든다. 세션 쿠키와 `requireAuth`, `requireRole(role)` 미들웨어다. 세션은 현재 활성 역할 하나만 가지며 `requireRole`은 활성 역할만 본다. 마지막 요청 후 `IDLE_TIMEOUT_MIN` 분이 지나면 세션을 만료시킨다(시계는 주입 가능하게 한다, FR-002, FR-007)
- [X] T024 [API] `backend/src/app.ts`를 만든다. Express 조립, `/api/v1` 라우팅, 오류 처리기, 모듈 라우터 등록 지점을 둔다
- [X] T025 [P] [API] `backend/tests/lint/boundaries.ts`를 만든다. 모듈 의존 방향(순환 금지)과 테이블 쓰기 소유(모듈당 배타적)를 정적 검사하고 `npm run lint:boundaries`에 연결한다 (R3, SD_04)

### 어댑터

- [X] T026 [P] [AUTH] `backend/src/adapters/sso/` 에 인터페이스, 실제 SSO(연동 정보 없음, 설정 필수), 시험용 구현을 만든다. 시험용은 운영 환경에 존재하지 않아야 한다 (R7)
- [X] T027 [P] [API] `backend/src/adapters/llm/` 에 인터페이스와 시험용 구현(일치·불일치·지연·실패 모드 선택)을 만든다. 실제 공급원 구현은 보안성 검토 통과 전까지 꺼진다 (R6)
- [X] T028 [P] [API] `backend/src/adapters/certificate/` 에 인터페이스와 시험용 구현(성공·실패·무응답)을 만든다 (R11)

### M13 evidence와 M01 identity (공통 기반)

- [X] T029 [API] `backend/src/modules/m13-evidence/gate.service.ts`를 만든다. `v_gate_judgment` 기준 현재 차단 판단, 게이트 이벤트 기록(발생·해제 시 사유 보존, FR-044)을 한다. 해제 API는 외부에 노출하지 않는다 (R8, FR-043)
- [X] T030 [P] [API] `backend/src/modules/m13-evidence/requests.service.ts`를 만든다. 요청형 게이트의 요청 보내기와 중복 거부를 구현한다 (`POST /evidence/{id}/requests`, `GET /gates/judgment`)
- [X] T031 [P] [API] `backend/src/modules/m13-evidence/trace.service.ts`를 만든다. `GET /trace/{type}/{id}` 역추적(점수·집계·탑재 값·차단의 근거)을 구현한다 (FR-083)
- [X] T032 [API] `backend/src/modules/m13-evidence/worklist.service.ts`와 라우터를 만든다. `GET /worklist`는 역할별 항목을 돌려주고 받은 요청을 맨 위에 둔다. 보안 담당자의 작업 목록에는 IT 담당자가 보낸 보안성 검토 요청이 올라간다 (FR-002, FR-005)
- [X] T033 [AUTH] `backend/src/modules/m01-identity/auth.service.ts`를 만든다. `/auth/login`, `/auth/callback`, `/auth/test-login`, `/auth/logout`, 인증 시도 기록(`auth_attempt`). 자체 비밀번호·가입 수단 없음 (FR-001)
- [X] T034 [P] [AUTH] `backend/src/modules/m01-identity/access-request.service.ts`를 만든다. `POST /auth-attempts/{id}/access-requests`는 미식별 실패자도 가능하고 중복 발송을 거부하며 개인 작업 내용은 노출하지 않는다 (FR-004, F4)
- [X] T035 [AUTH] `backend/src/modules/m01-identity/roles.service.ts`를 만든다. `GET /me`, `GET /users`(마스킹), `PUT/DELETE /users/{id}/roles/{role}` (IT 전용, 본인 대상 거부, `user_role_audit` 기록). 현업 전문가 역할은 `expert_job` 직무(급여·회계·영업) 1개 이상을 함께 받아야 하고 없으면 400, 직무 변경도 이력에 남긴다. `GET /me`는 `roles`와 `activeRole`을 돌려준다 (FR-006, FR-080)
- [ ] T036 [P] [AUTH] `backend/tests/contract/identity.test.ts`를 만든다. G3 차단, 접근 요청 중복 거부, 본인 역할 변경 거부, 역할 이력, 시험용 인증 운영 환경 404
- [X] T037 [P] [API] `backend/tests/contract/gates_no_clear_api.test.ts`를 만든다. 관리자 포함 어떤 역할로도 게이트 해제·강제 게시·강제 수료 경로가 존재하지 않음을 라우트 목록으로 단언한다 (원칙 II, FR-043)
- [X] T038 [P] [DB] `backend/seeds/`에 합성 시드를 만든다. 사용자(역할별, 보안 담당자·신입사원+전문가 다중 역할 사용자·직무가 다른 전문가 2명 이상 포함), SOP 문서·조문, 클론 화면, 오류 원문, 직무별 후보 업무를 넣고 시험용·가상 프로그램임을 표시하며 심어 둔 민감 표식 값은 SC-003 검색용으로 목록화한다 (R13)

- [X] T131 [P] [API] `backend/src/modules/m01-identity/holiday.service.ts`와 라우터를 만든다. `GET/POST/DELETE /holidays`는 IT 담당자만 등록·삭제하고 변경자·시각을 남기며 조회는 로그인 사용자 전체에 열린다. 목록이 비어 있으면 토·일만 제외한다 (A24)
- [X] T132 [P] [API] `backend/src/platform/business-days.ts`와 `backend/tests/unit/business_days.test.ts`를 만든다. `addBusinessDays(start, n, holidays)`와 `isOverdue(startedAt, now, holidays)`를 순수 함수로 둔다(토·일과 공휴일 제외, 시계 주입). 금요일 발생 후 화요일, 공휴일이 낀 주, 목록 비어 있는 경우를 시험한다 (FR-057, A24)
- [X] T133 [AUTH] `backend/src/modules/m01-identity/auth.service.ts`에 `POST /auth/switch-role`을 추가한다. 사용자가 가진 역할로만 전환하고 역할이 하나면 자동 선택하며, 전환 시 세션의 활성 역할을 바꾸고 작업 목록·화면 권한이 즉시 따른다. 다른 사용자의 역할로는 403 (FR-002). T033 이후
- [ ] T134 [P] [AUTH] `backend/tests/contract/roles_session.test.ts`를 만든다. 다중 역할 사용자는 한 번에 한 역할만 동작하고 비활성 역할의 경로는 403, 전환 뒤 작업 목록이 바뀜, 전문가 역할에 직무 없이 부여 시 400, 보안 담당자 부여·회수와 이력, 무동작이 `IDLE_TIMEOUT_MIN`분을 넘기면 401(주입 시계), 재로그인 후 실습 이어하기 위치가 마지막 제출 단계 (FR-002, FR-006, FR-007)
- [ ] T135 [P] [DB] `backend/tests/schema/clarification_rules.test.ts`를 만든다. `expert_resolution`의 같은 `line_id`·`appeal_id` 두 번째 행 거부, 실습자·이의 신고자 본인의 확정 행 거부(`trg_resolution_bi`), `practice_run` 시나리오당 진행 중 2개 거부와 `aborted` 전환 뒤 새 진행 중 허용, `holiday`·`expert_job` 제약 (FR-049, FR-063)

### 프런트엔드 기반

- [X] T039 [P] [FE] `frontend/src/styles/`에 SD_05 스타일 토큰을 옮긴다 (`design/SD_05_스타일가이드_디지털사수.html` 기준). 클론 프레임에는 서비스 토큰을 적용하지 않는다
- [X] T040 [P] [FE] `frontend/src/api/`에 `contracts/openapi.yaml`에서 타입을 생성하는 스크립트와 fetch 클라이언트를 만든다
- [X] T041 [P] [COMP] `frontend/src/components/`에 C1~C6 공통 컴포넌트를 만든다 (진행 표시 C1, 게이트 차단 블록, 사유가 붙는 비활성 버튼, 상태 글자 배지, 마스킹 표시 등). 차단 블록은 닫을 수 없고, 포커스 이동과 스크린리더 안내를 한다. 표준 문구는 API `GateBlock`에서만 가져온다 (FR-041, FR-042, FR-085, FR-081)
- [X] T042 [P] [FE] `frontend/src/stores/session.ts`와 `frontend/src/router/index.ts`를 만든다. ui-routes.md 경로·역할 가드, 시험용 인증·AI 고정 표시 배너 (공통 규칙)
- [X] T043 [FE] `frontend/src/pages/D0Dashboard.vue`와 SSO 로그인 대화상자 L1을 만든다. 기능 6개 잠금 사유 표시, G3 블록, 개인 작업 내용 비노출 (FR-003, FR-004)
- [X] T044 [FE] `frontend/src/pages/S0Work.vue`를 만든다. 역할별 작업 목록, 받은 요청이 맨 위 (FR-002, FR-005, FR-082)
- [X] T045 [FE] `frontend/src/pages/R1Roles.vue`를 만든다. IT가 사용자 역할(보안 담당자 포함)을 부여·회수하고 전문가의 직무를 지정하며 이력을 본다. SD_05 패턴과 C1~C6만 사용 (FR-006)
- [ ] T143 [P] [US2] [DB] `backend/tests/schema/clone_definition_immutable.test.ts`를 만든다. 게시된 판의 `clone_screen`·`clone_field` 수정·삭제 거부, 새 판 생성 시 정의 복사, 다른 직무 전문가의 정의 쓰기 403, 이전 판 실습이 당시 정의로 표시됨 (FR-026). T011·T063 이후
- [X] T144 [P] [US1] [FE] `frontend/src/pages/PracticeHistory.vue`와 `GET /runs`·`GET /mission-gradings` 이력 응답을 보강한다. 신입사원이 본인의 과거 실습·피드백·채점 결과를 당시 판의 배점·조문으로 다시 열람하고 타인 이력은 403 (FR-067). T086 이후
- [X] T145 [P] [FE] `frontend/src/pages/H1Holidays.vue`를 만든다 (`/admin/holidays`, it). 공휴일 등록·삭제와 목록 조회. 신규 화면이므로 SD_05 패턴과 C1~C6만 사용 (A24). T131 이후
- [ ] T146 [P] [US1] [API] `backend/tests/contract/feedback_latency.test.ts`를 만든다. 시험용 AI의 응답 시간 분포로 단계 제출 응답 중앙값 10초 이내(SC-017)와 95%가 30초 안(SC-006), 입력 측에 연결 조문 인용 제약이 항상 포함됨(FR-051)을 확인한다. T075·T083 이후
- [X] T136 [P] [COMP] `frontend/src/components/RoleSwitcher.vue`와 라우터 가드를 만든다. 역할이 둘 이상이면 현재 역할 표시와 전환 수단을 헤더에 두고, 전환하면 S0로 이동해 해당 역할의 작업 목록만 연다. 현재 역할에 맞지 않는 경로는 막는다 (FR-002). T133 이후
- [X] T137 [P] [FE] `frontend/src/composables/idleTimeout.ts`를 만든다. 서버 설정의 무동작 시간을 받아 만료 1분 전에 "저장하지 않은 입력이 사라질 수 있습니다"를 닫을 수 없는 글자 안내로 보이고(스크린리더 즉시 안내, FR-085), 만료되면 로그아웃 화면으로 보낸 뒤 재로그인 시 S4가 마지막 제출 단계부터 이어지게 한다 (FR-007)
- [ ] T046 [P] [FE] `frontend/tests/e2e/foundation.spec.ts`를 만든다. D0 잠금 표시, 시험용 로그인, 역할별 S0, 역할에 맞지 않는 경로 진입 차단, 시험용 배너, 다중 역할 사용자의 역할 전환, 무동작 만료 1분 전 안내와 로그아웃(시계 단축 설정은 시험 환경에서만)

**Checkpoint**: 마이그레이션이 일회용 DB에 적용되고 V01~V36·F1~F6 시험이 통과하며, 로그인과 역할별 작업 목록이 동작한다.

---

## Phase 3: User Story 3 - IT 담당자가 민감 데이터를 비식별화해 탑재한다 (Priority: P1) 🎯

**Goal**: 원본 민감 값 없이 변환·점검·보안성 검토를 통과한 데이터만 실습 환경에 탑재한다.

**Independent Test**: 민감 항목이 든 표본 원천을 반입해 변환·점검·승인을 거친 뒤, 탑재 결과와 모든 화면·로그에 원본 값이 없고 실습 화면에는 변환 값만 보인다.

### Tests for User Story 3

- [ ] T047 [P] [US3] [API] `backend/tests/contract/intake_g0_g1.test.ts`를 만든다. G0(잔존 시 승인 거부, 위치는 원천·레코드 번호·패턴 종류만), 재변환 전 탑재 차단, G1(보안성 검토 미통과 시 승인 거부, 해제 수단 없음), 승인 후 읽기 전용, 반입 기능 꺼짐 시 409, IT 담당자·관리자의 검토 결과 기록 시도는 403(요청만 가능), 중복 요청 거부
- [ ] T048 [P] [US3] [DB] `backend/tests/schema/intake_rules.test.ts`를 만든다. 원본 유지 선택지 없음, 반입 건당 탑재 1회, 승인 쓰기 경로 강제를 DB 제약으로 거부하는지 확인한다
- [ ] T049 [P] [US3] [API] `backend/tests/contract/no_raw_values.test.ts`를 만든다. 시드의 민감 표식 값을 심은 표본을 반입한 뒤 DB 전 테이블, 로그, API 응답에서 원본 값이 0건임을 전수 검색한다 (SC-003)

- [ ] T138 [P] [US3] [API] `backend/tests/contract/infosec_role.test.ts`를 만든다. 보안 담당자만 검토 결과를 기록할 수 있고 IT 담당자·관리자·전문가는 403, 근거 문서 번호 없으면 400, 입력자·시각 이력, 보안 담당자 작업 목록에 IT의 재검토 요청이 올라옴, 기록 없는 반입 건·공급원은 G1(FR-055 전송 거부)로 처리됨 (A5, FR-043)

### Implementation for User Story 3

- [X] T050 [P] [US3] [API] `backend/src/modules/m02-intake/sensitive-detector.ts`를 만든다. 민감 항목 식별과 민감 구분 분류. 기준은 보안 부서 제공 전까지 설정 필수 (원칙 IV)
- [X] T051 [P] [US3] [API] `backend/src/modules/m02-intake/transform-engine.ts`를 만든다. 항목별 마스킹·합성 변환. 원본 값은 요청 처리 중 메모리에서만 다루고 즉시 버린다 (R5, FR-012)
- [X] T052 [US3] [API] `backend/src/modules/m02-intake/intake.service.ts`와 라우터를 만든다. `GET/POST /intake-batches`, `POST /intake-batches/{id}/import`(값 비저장), `PATCH /intake-batches/{id}/fields`(mask·synthetic만, 구분별 일괄 선택), `POST /intake-batches/{id}/transform-runs`(원천은 파일 재첨부 필수, 전량 합성은 처리 방식 단계 건너뜀), `GET /transform-runs/{id}`
- [X] T053 [US3] [API] `backend/src/modules/m03-prechecks/residual-check.service.ts`를 만든다. `POST /transform-runs/{id}/validate` 잔존 점검(G0), 위치는 값 없이 기록한다 (FR-013)
- [X] T054 [P] [US3] [API] `backend/src/modules/m03-prechecks/infosec-review.service.ts`를 만든다. `POST /intake-batches/{id}/infosec-reviews`, `GET /intake-batches/{id}/findings` (G1, FR-014). 결과 기록은 보안 담당자 역할만 가능하고 통과·미통과, 대상, 일자, 근거 문서 번호(필수)와 입력자·시각을 남긴다. IT 담당자는 재검토 요청만 보낸다 (A5)
- [X] T055 [US3] [API] `backend/src/modules/m04-loading/loading.service.ts`를 만든다. `POST /intake-batches/{id}/approve`(H1)는 G0·G1을 서비스에서 강제하고, 통과한 회차만 `loaded_dataset`에 고정 참조하며 `GET /loaded-datasets/{id}`는 변환 값만 돌려준다 (FR-014, FR-015)
- [X] T056 [US3] [FE] `frontend/src/pages/S1Intake.vue`를 만든다 (`/intake/:batchId`, it). 원본 값 열 없음, 마스킹·합성 선택지 둘뿐, G0·G1 차단 블록, 재검토 요청, 영향 확인 후 승인 (`design/UC_02_민감데이터마스킹탑재_화면설계.html` 기준)
- [ ] T057 [P] [US3] [FE] `frontend/tests/e2e/intake.spec.ts`를 만든다. 반입→변환→G0→재선택→통과→승인, G1 보류, 전량 합성 건너뜀 안내
- [X] T058 [US3] [DB] `backend/seeds/loaded_dataset.ts`를 만든다. US1·US2 시험용으로 탑재 완료된 합성 데이터 1건을 시드에 추가한다

**Checkpoint**: US3 단독으로 시험 가능. 원본 값이 어디에도 남지 않는다.

---

## Phase 4: User Story 2 - 현업 전문가가 시나리오와 채점 기준을 저작·게시한다 (Priority: P1)

**Goal**: 조문이 연결된 시나리오를 저작해 게시하면 불변 판이 되어 실습·편성 대상에 오른다.

**Independent Test**: SOP 데이터셋만 있는 상태에서 시나리오 1건을 만들어 게시하고, 편성·실습 대상 목록에 나타난다.

### Tests for User Story 2

- [ ] T059 [P] [US2] [API] `backend/tests/contract/authoring_g2.test.ts`를 만든다. 다른 직무 전문가의 시나리오 열람·수정·게시 403, 같은 직무 다른 전문가의 수정·게시 허용과 이력 기록. G2(미연결 단계 게시 거부), 끊긴 분기·종단 없음·서술형만 구성 거부, Rubric 미등록은 경고만, 저장하지 않은 변경 차단, 5건 초과 경고(비차단)·3건 미만 안내
- [ ] T060 [P] [US2] [DB] `backend/tests/schema/published_immutable.test.ts`를 만든다. 게시된 판의 단계·선택지·미션·예외 케이스 수정·삭제 거부, 게시 취소 불가, 시나리오당 초안 1개
- [ ] T061 [P] [US2] [API] `backend/tests/contract/authoring_concurrency.test.ts`를 만든다. `revision` 불일치 저장 시 409로 덮어쓰지 않음, 게시 판 저장 409, 새 판 요청 시 기존 초안 반환

### Implementation for User Story 2

- [X] T062 [P] [US2] [API] `backend/src/modules/m05-reference/sop.service.ts`를 만든다. `GET /sop-clauses`(검색), `GET /sop-clauses/{id}` (FR-022, FR-054)
- [X] T063 [P] [US2] [API] `backend/src/modules/m05-reference/clone-screen.service.ts`를 만든다. `GET /clone-screens/{key}`로 화면 정의와 필드 규칙, 오류 원문을 돌려준다. 정의는 판(`version_id`)에 귀속하며 쓰기(`PUT /scenario-versions/{id}/clone-screens/{key}`)는 담당 직무 전문가만, 게시된 판은 409. 새 판 생성 시 정의를 함께 복사한다 (R9, FR-026)
- [X] T064 [US2] [API] `backend/src/modules/m06-authoring/scenario.service.ts`를 만든다. `GET/POST /scenarios`(직무 템플릿으로 v1 초안, 담당 직무 `expert_job`의 시나리오만 조회·수정·게시 가능하고 다른 직무는 403, 수정자·게시자 이력 기록), `POST /scenarios/{id}/versions`(초안이 있으면 반환, 아니면 내용 복사), `GET /scenario-versions/{id}`, `GET/POST /task-candidates`
- [X] T065 [US2] [API] `backend/src/modules/m06-authoring/compose.service.ts`를 만든다. `POST /scenario-versions/{id}/compose` 초안 저장(미션·단계·선택지·조문 연결·예외 케이스·모범 답안·Rubric(기준과 양수 배점). `revision` 충돌 검출). 모범 답안은 필드별 값의 구조화 텍스트 (A10)
- [X] T066 [US2] [API] `backend/src/modules/m06-authoring/findings.service.ts`를 만든다. `GET /scenario-versions/{id}/findings`로 차단·경고·안내를 나눠 단계 위치와 함께 돌려준다 (FR-023)
- [X] T067 [US2] [API] `backend/src/modules/m06-authoring/publish.service.ts`를 만든다. `POST /scenario-versions/{id}/approve`(H2)는 G2와 구조 차단을 서비스에서 강제하고 DB 트리거가 한 번 더 막는다. 게시 후 같은 시나리오의 이전 게시 판을 '이전 판'으로 표시한다 (FR-024, FR-025)
- [X] T068 [US2] [FE] `frontend/src/pages/S2Authoring.vue`를 만든다 (`/authoring/:versionId`, expert). 게시 점검 패널(차단·경고·안내, 항목에서 해당 위치 이동), 조문 검색·연결, 되돌릴 수 없음 확인 후 게시, 저장 실패 시 입력 보존, 이탈 확인 (`design/UC_01_직무별분기형시나리오설계_화면설계.html` 기준)
- [ ] T069 [P] [US2] [FE] `frontend/tests/e2e/authoring.spec.ts`를 만든다. 미연결·끊긴 분기 게시 비활성과 이동, 게시 후 읽기 전용, 새 판 초안 복사
- [X] T070 [US2] [DB] `backend/seeds/scenario_published.ts`를 만든다. US1 시험용으로 게시된 시나리오 1건(분기·입력 폼·서술 단계, 연결 조문, 모범 답안, Rubric)과 Rubric 없는 미션 1건을 시드에 추가한다

**Checkpoint**: US2 단독으로 시험 가능. 게시된 판이 불변이다.

---

## Phase 5: User Story 1 - 신입사원이 클론 샌드박스에서 실습하고 근거 있는 피드백을 받는다 (Priority: P1) 🎯 MVP

**Goal**: 신입사원이 클론 화면에 입력하고 단계를 제출해, 연결 조문으로 검증된 피드백만 받는다.

**Independent Test**: 시드로 게시 시나리오 1건과 탑재 데이터 1건이 있는 상태에서 로그인부터 단계 제출, 피드백 확인까지 혼자 마친다. (US2·US3 화면 없이 시드만으로 가능)

### Tests for User Story 1

- [ ] T071 [P] [US1] [API] `backend/tests/contract/practice_g4.test.ts`를 만든다. 검증 위반 시 G4로 단계 제출·최종 제출 거부, 최신 시도만 G4 판정(F3), 모든 시도와 위반 보존, 분기는 선택지 필수, 탑재 데이터 없는 시나리오 실습 시작 차단, 판·데이터셋 고정, 새 판 게시 후에도 진행 중 실습은 시작한 판으로 이어 하고 그 판으로 채점(자동 중단·교체 없음), 시나리오당 진행 중 실습 1개(두 번째 시작은 기존 건이 `aborted`로 기록된 뒤에만 성공, 삭제 없음), 중단된 실습은 이수·판정 대상 제외, 이어 하기
- [ ] T072 [P] [US1] [API] `backend/tests/contract/feedback_g5.test.ts`를 만든다. 시험용 AI 일치/불일치/지연/장애에 대해 불일치 시 AI 문장·인용이 API 응답에 없고(원칙 I, SC-004) 연결 조문 원문만 돌려주며 다음 단계는 막히지 않음, 일치 시 교정 내용 없이 근거와 다음 행동, 입력 오류가 남은 제출은 분석 요청 안 함, 추가 질문 응답 전 잠금, 재요청 횟수 무제한
- [ ] T073 [P] [US1] [API] `backend/tests/contract/llm_gateway.test.ts`를 만든다. 보안성 검토 통과 기록이 없으면 전송하지 않고 조문 원문으로 대체, 자유 입력에 전화번호 형식이 있으면 전송·기록(`llm_transmission`, `feedback_turn`, `step_input_value`) 모두 없이 수정 안내, 전송 내용에 변환 값·조문·제출·질문 외 항목이 없음 (FR-055, SC-003)
- [ ] T074 [P] [US1] [DB] `backend/tests/schema/llm_transmission.test.ts`를 만든다. 대상은 `turn_id`와 `line_id` 중 하나만, 수정·삭제 거부, 공급원별 최신 결과 pass일 때만 전송 가능

### Implementation for User Story 1

- [X] T075 [US1] [API] `backend/src/modules/m14-llm-gateway/gateway.service.ts`를 만든다. AI 전송의 단일 지점. 공급원 보안성 검토 통과 확인 → 민감 패턴 점검 → 어댑터 호출 → `llm_transmission` 기록(실제 전송 내용, 민감 값 제외). 허용 시간 설정 필수(출처 A4/소유자 결정 30초) (R6, FR-053, FR-055, FR-084)
- [X] T076 [P] [US1] [API] `backend/src/modules/m14-llm-gateway/sensitive-check.ts`를 만든다. 자유 입력의 민감 패턴 검출. 검출 시 입력을 어디에도 저장하지 않는 반환값을 낸다 (원칙 III)
- [X] T077 [P] [US1] [API] `backend/src/modules/m03-prechecks/provider-review.service.ts`와 라우터를 만든다. `GET/POST /llm-provider-reviews` (기록은 보안 담당자 전용, 근거 문서 번호 필수, 조회는 IT 담당자도 가능, FR-055)
- [X] T078 [P] [US1] [API] `backend/src/modules/m14-llm-gateway/transmissions.router.ts`를 만든다. `GET /llm-transmissions` 감사 조회 (보안 담당자 전용, IT 담당자·관리자 403, FR-084)
- [X] T079 [US1] [API] `backend/src/modules/m08-practice/run.service.ts`를 만든다. `GET/POST /runs`(실습 시작 시 현재 게시 판과 탑재 데이터셋 고정, 재실습은 `retry_of`, 탑재 데이터 없으면 사유와 함께 409), `GET /runs/{id}`(이어 하기 위치), `POST /runs/{id}/end`, `POST /runs/{id}/abort`. 진행 중 실습이 있으면 새 시작은 409로 이어 하기 위치를 안내하고, `startFresh` 요청이면 기존 건을 `aborted`로 바꾼 뒤(같은 트랜잭션) 현재 게시 판으로 시작한다. 목록 응답에 진행 중 실습의 판이 현재 게시 판보다 이전이면 `newerVersionAvailable`을 둔다 (FR-033, FR-045, FR-049)
- [X] T080 [US1] [API] `backend/src/modules/m08-practice/validation.service.ts`를 만든다. `clone_field`의 선언형 `rule`로 검증하고 `error_code`의 오류 원문을 돌려준다. 칸 이동 시와 제출 시 모두 같은 규칙 (FR-046, R9)
- [X] T081 [US1] [API] `backend/src/modules/m08-practice/attempt.service.ts`를 만든다. `POST /runs/{id}/attempts`로 모든 제출 시도·입력값·위반을 보존하고 G4를 서버에서 강제한다. 단계 제출 후에만 다음 단계, 종단까지 제출 후에만 최종 제출. 점검에 걸린 자유 입력은 저장하지 않는다 (FR-047, FR-048)
- [X] T082 [P] [US1] [API] `backend/src/modules/m08-practice/sandbox-error.service.ts`를 만든다. `POST /runs/{id}/sandbox-errors`로 오류 기록 번호를 발급하고 직전 제출 단계 상태로 복원한다 (FR-050)
- [X] T083 [US1] [API] `backend/src/modules/m09-feedback/feedback.service.ts`를 만든다. `POST /feedback/compose`, `GET /feedback/{id}`. 분석 요청에는 "연결 조문만 인용할 것" 제약을 항상 포함한다(FR-051). 인용이 1건 이상이고 모두 해당 단계 연결 조문일 때만 `v_feedback_display` 표시본을 돌려주고, 그 밖에는 G5로 AI 문장 없이 연결 조문 원문으로 대체한다. 인용 원자료는 감사용 보존. 시간 초과·장애는 게이트 아님. 응답 전 추가 질문 잠금. 범위 밖 질문 한 줄 안내 (FR-051~054, 원칙 I)
- [X] T084 [US1] [COMP] `frontend/src/clone/`에 클론 프레임 컴포넌트를 만든다. `clone_screen`·`clone_field` 정의를 렌더링하고 서비스 토큰을 적용하지 않으며 시뮬레이터 안내와 시각적으로 분리한다 (FR-046)
- [X] T085 [US1] [FE] `frontend/src/pages/S4Practice.vue`를 만든다 (`/practice/:runId`, trainee). 왼쪽 클론 프레임·오른쪽 디지털 사수 3:2, 분석 진행 글자 표시, G4·G5 차단 블록, 조문 원문 한 번 선택 열람(연결 단계·판 표시), 닫을 수 없는 오류 띠와 기록 번호, 이어 하기. 면책 문구·남은 횟수 표시 없음 (`design/UC_03_…화면설계.html`, `UC_04_…화면설계.html` 기준)
- [X] T086 [US1] [FE] `frontend/src/pages/PracticeList.vue`를 만든다. 신입사원의 배정 시나리오와 현재 게시 판 목록, 실습 이력. 진행 중 실습이 있으면 '이어하기'를 기본으로 보이고 "새 판 있음"을 글자로 안내하며 '새로 시작'은 기존 건이 중단 기록됨을 알리는 확인 뒤에만 실행한다 (FR-033, FR-049). `/work`에서 진입
- [ ] T087 [P] [US1] [FE] `frontend/tests/e2e/practice.spec.ts`를 만든다. quickstart 시나리오 3(G4), 4(AI 일치·불일치·지연), 5(전화번호 형식 질문), 화면 오류 복구, 중단 후 이어 하기

**Checkpoint**: US1 단독으로 시드만으로 시험 가능. **MVP 범위**.

---

## Phase 6: User Story 4 - 신입사원이 미션 채점 결과를 확인하고 판정 오류를 신고한다 (Priority: P2)

**Goal**: 미션을 Rubric으로 채점하고 결과·이의·재실습 흐름을 제공한다.

**Independent Test**: Rubric이 있는 시나리오 미션을 끝까지 제출해 결과 표가 나오고 재실습을 시작할 수 있다.

### Tests for User Story 4

- [ ] T088 [P] [US4] [API] `backend/tests/contract/grading_g6_g7.test.ts`를 만든다. G6(Rubric 없는 단계가 하나라도 있으면 미채점, 201 응답, 결과 확인·신고 비활성, 종료·재실습 활성), G7(서술 AI 평가 실패 시 평가 보류, 객관 항목과 점수 분리, 전문가 큐 자동 등록), 점수가 배점 초과 불가, 근거 조문은 연결 조문만, 모범 답안 비공개, 본인 결과만 조회
- [ ] T089 [P] [US4] [API] `backend/tests/contract/appeal.test.ts`를 만든다. 단계 지정과 10~500자 사유 필수, 결과당 1회, 확인 완료 후 신고 불가, 처리된 이의 재신고 불가, 상태 우선순위 이의 검토 대기 > 미채점 > 채점 중 > 서술 평가 보류 > 정상 (FR-059)

### Implementation for User Story 4

- [X] T090 [US4] [API] `backend/src/modules/m10-grading/grading.service.ts`를 만든다. 분기·입력 폼은 Rubric과 모범 답안으로 완전 일치 비교, 서술은 M14를 통해 AI 보조 평가, 평가 방식을 행마다 기록, 부분 채점 없음. 서술 평가 실패나 공급원 미승인은 평가 보류 (FR-056, A10)
- [X] T091 [US4] [API] `backend/src/modules/m10-grading/grading.router.ts`를 만든다. `GET /mission-gradings`(신입 본인, 관리자는 예외 건), `GET /mission-gradings/{id}`, `POST /mission-gradings/compare`, `POST /mission-gradings/{id}/confirm`. 응답의 상태·점수는 `v_grading_status`·`v_effective_line` 기준 (FR-059, FR-060, FR-065)
- [X] T092 [P] [US4] [API] `backend/src/modules/m10-grading/appeal.service.ts`를 만든다. `POST /mission-gradings/{id}/appeal` (FR-058). 이의 발생 시 해당 시나리오 직무 전문가 큐에 자동 반영된다 (FR-057)
- [X] T093 [P] [US4] [API] `backend/src/modules/m10-grading/rubric-request.service.ts`를 만든다. 관리자의 전문가 대상 Rubric 등록 요청을 M13 요청으로 보낸다 (FR-062, FR-066)
- [X] T094 [US4] [FE] `frontend/src/pages/S5AGradingResult.vue`를 만든다 (`/gradings/:id`, trainee). 단계별 유형·평가 방식·점수·감점 사유·근거 조문, 평가 보류 점수 분리 표시, '전문가 검토 대기'·'확정 점수 아님' 표시, 신고 사유 입력, 확인 후 재실습·종료 (FR-061)
- [X] T095 [US4] [FE] `frontend/src/pages/S5BGradingAdmin.vue`를 만든다 (`/admin/gradings`, admin). 미채점과 이의 검토 대기를 마스킹 이름으로 조회, Rubric 등록 요청만 가능. 3영업일을 넘긴 평가 보류·이의 건은 '지연' 글자 배지로 표시한다 (FR-057)
- [ ] T096 [P] [US4] [FE] `frontend/tests/e2e/grading.spec.ts`를 만든다. 채점 결과 표시, 미채점 흐름, 서술 평가 보류(시험용 AI 실패), 신고와 재신고 불가, 재실습 시 현재 게시 판

**Checkpoint**: US4 단독 시험 가능.

---

## Phase 7: User Story 7 - 현업 전문가가 평가 보류와 이의 건을 검토해 점수를 확정한다 (Priority: P2)

**Goal**: 전문가가 보류·이의 건을 확정해 G7을 해제하고 이력을 남긴다.

**Independent Test**: 보류 건 1건과 이의 건 1건을 확정해 신입사원 결과와 HR 집계에 반영되고 원래 결과도 이력에 남는다.

### Tests for User Story 7

- [ ] T097 [P] [US7] [API] `backend/tests/contract/expert_resolution.test.ts`를 만든다. 담당 직무 건만 보임, 배점 초과·연결 안 된 조문·사유 없음·대상 없는 확정 거부(서비스와 `trg_resolution_bi` 양쪽), 확정 시 G7 해제와 `gate_event` 기록, 원래 결과 보존과 최신 확정 사용, 확정 점수에 '전문가 확정' 표시, 미채점 건에는 점수 직접 부여 불가 (FR-066). 동시 확정·본인 건 확정·지연은 T141, T142에서 시험한다
- [ ] T098 [P] [US7] [DB] `backend/tests/schema/expert_resolution.test.ts`를 만든다. `expert_resolution` 추가만 가능(수정·삭제 거부)과 `v_effective_line`이 최신 행을 반영하는지 확인한다

- [ ] T141 [P] [US7] [API] `backend/tests/contract/expert_queue_delay.test.ts`를 만든다(주입 시계). 발생 후 3영업일 이내는 일반, 초과하면 '지연'이고 큐 맨 위, 주말·등록된 공휴일은 세지 않음, 관리자 채점 관리 목록에도 지연 표시, 점수가 자동 부여되거나 다른 전문가에게 재배정되지 않음 (FR-057, SC-014)
- [ ] T142 [P] [US7] [API] `backend/tests/contract/expert_concurrency.test.ts`를 만든다. 같은 직무 전문가 둘이 같은 건을 동시에 확정하면 한 건만 성공하고 나머지는 409와 기존 확정 결과(확정자, 시각, 점수, 사유)를 받으며 기존 행이 바뀌지 않음, 다른 직무 전문가는 건이 안 보이고 확정 403, 신입사원+전문가 다중 역할 사용자가 전문가 역할로 본인 이의·본인 실습 건을 확정하면 거부 (FR-002, FR-063)

### Implementation for User Story 7

- [X] T099 [US7] [API] `backend/src/modules/m10-grading/resolution.service.ts`를 만든다. `POST /grading-lines/{id}/resolution`(보류 확정), `POST /appeals/{id}/resolution`(유지 또는 변경). 서비스에서 한 번 점검한 뒤 DB 트리거에 한 번 더 막히도록 한다. 해제는 확정 행 추가의 결과로만 발생한다. 같은 건에 먼저 확정한 쪽이 유효하며 나중 시도는 UNIQUE 위반을 잡아 409와 기존 확정 결과(확정자, 시각, 점수, 사유)를 돌려주고 덮어쓰지 않는다. 확정자가 실습자 본인이거나 이의 신고자 본인이면 활성 역할과 무관하게 거부한다 (원칙 II, FR-002, FR-063, FR-064)
- [X] T100 [P] [US7] [API] `backend/src/modules/m10-grading/expert-queue.service.ts`를 만든다. `GET /expert-queue`는 `v_expert_queue` 기준으로 담당 직무(`app_user.job_family`)의 미확정 보류·미처리 이의를 돌려준다. 직무는 `expert_job` 기준이며 여러 직무의 전문가는 합집합을 본다. 발생 후 3영업일(T131 공휴일 목록, T132 `business-days`)을 넘긴 건은 `delayed: true`로 표시하고 정렬 맨 위에 둔다. 점수 자동 부여와 자동 재배정은 하지 않는다 (FR-057)
- [X] T101 [US7] [FE] `frontend/src/pages/E1ExpertQueue.vue`와 `E1ExpertDetail.vue`를 만든다 (`/expert/queue`, `/expert/queue/:id`, expert). 제출 내용·실습한 판의 Rubric과 배점·연결 조문·원래 점수·신고 사유, 점수·조문·사유 입력, 거부 사유 표시. 큐 맨 위 '지연' 배지, 동시 확정으로 거부되면 기존 확정 결과를 보여 준다. 신규 화면이므로 SD_05 패턴과 C1~C6만 사용 (ui-routes.md)
- [ ] T102 [P] [US7] [FE] `frontend/tests/e2e/expert.spec.ts`를 만든다. 직무별 큐 분리, 확정 후 신입 결과에 확정 표시, 배점 초과 거부 (quickstart 12)

**Checkpoint**: US4+US7로 보류·이의 경로가 닫힌다.

---

## Phase 8: User Story 5 - HR이 온보딩 과정을 편성하고 신입사원을 배정한다 (Priority: P2)

**Goal**: 게시된 판으로 커리큘럼을 편성하고 신입사원을 배정한다.

**Independent Test**: 게시 시나리오 2건으로 커리큘럼을 저장하고 신입사원 1명을 배정해 그 신입사원의 실습 목록에 반영된다.

### Tests for User Story 5

- [ ] T103 [P] [US5] [API] `backend/tests/contract/curriculum_h3.test.ts`를 만든다. 게시된 판만 편성 가능, 이전 판 포함 시 배정 409와 교체 수단(`POST /curricula/{id}/pin`), 배정 즉시 신입 실습 목록 반영, 과정 직무와 다른 배정은 막지 않고 안내, 새 판 게시 후 HR 할 일 표시와 이수 감소 없음(F2), 미배정 신입사원 할 일
- [ ] T104 [P] [US5] [DB] `backend/tests/schema/assignment_stale.test.ts`를 만든다. `trg_assignment_bi`가 현재 게시 판이 아닌 판을 담은 커리큘럼으로의 새 배정을 거부하고 `v_assignment_stale`이 해당 과정을 보여 주는지 확인한다

### Implementation for User Story 5

- [X] T105 [US5] [API] `backend/src/modules/m07-curriculum/curriculum.service.ts`를 만든다. `GET/POST /curricula`(과정 목록과 할 일), `POST /curricula/{id}/pin`(게시 판 고정과 최신 판 교체). 교육 기간·일정 항목은 만들지 않는다 (FR-030, FR-032)
- [X] T106 [US5] [API] `backend/src/modules/m07-curriculum/assignment.service.ts`를 만든다. `POST /curricula/{id}/training-sessions`, `POST /training-sessions/{id}/assignments`(H3 서비스 강제, DB 트리거 이중 방어). 배정 저장은 신입 실습 목록(`GET /runs`)에 즉시 반영된다 (FR-031, FR-033)
- [X] T107 [US5] [API] `backend/src/modules/m13-evidence/worklist.service.ts`에 HR 할 일(새 판 게시된 과정, 미배정 신입사원)을 추가한다 (FR-032, US5-5)
- [X] T108 [US5] [FE] `frontend/src/pages/S3Curriculum.vue`를 만든다 (`/curricula/:id`, hr). 게시 판만 표시, H3 차단과 '최신 게시 판으로 교체', 직무 불일치 안내 (`design/UC_06_…화면설계.html` §편성)
- [ ] T109 [P] [US5] [FE] `frontend/tests/e2e/curriculum.spec.ts`를 만든다. quickstart 13, 14

**Checkpoint**: US5 단독 시험 가능.

---

## Phase 9: User Story 6 - HR이 성과를 집계하고 수료를 처리한다 (Priority: P3)

**Goal**: KPI 표 조회, 기준 기반 수료 판정, 수료증 발급과 재시도.

**Independent Test**: 실습을 마친 신입사원 1명과 미달 신입사원 1명으로 판정해, 충족자만 발급 가능하고 미달자에게 미충족 항목이 표시된다.

### Tests for User Story 6

- [ ] T110 [P] [US6] [API] `backend/tests/contract/completion.test.ts`를 만든다. 충족·미충족(G8, 전 시나리오 이수 + 한 시나리오 객관 득점률 80% 미만, 대기 건 잔존), 과거 보류가 최신 정상 실습에 의해 판정을 막지 않음(F1), 판정은 항상 새 이력·강제 승인 인자 없음, 판정이 `criteria_id`로 당시 기준 참조, 서술 항목은 득점률 제외, 이수는 판 교체와 무관, 중단된 실습은 이수·판정 대상 아님, 차트 없음
- [ ] T111 [P] [US6] [API] `backend/tests/contract/certificate_g9.test.ts`를 만든다. 충족 판정에서만 발급 요청 가능, 시도마다 이력, G9 실패 후 재시도, 발급 완료 후 재발급 거부, 무응답은 실패 기록하되 재시도로 중복 발급 없음 (FR-074, FR-084)
- [ ] T112 [P] [US6] [DB] `backend/tests/schema/kpi_views.test.ts`를 만든다. `v_assignment_kpi`에서 한 실습이 두 채점 상태로 중복 집계되지 않음(F5), `v_objective_rate`·`v_judgment_target_run` 계산, `completion_criteria` 추가만 가능

### Implementation for User Story 6

- [X] T113 [US6] [API] `backend/src/modules/m11-completion/kpi.service.ts`를 만든다. `GET /training-sessions/{id}/kpi`, `GET /assignments/{id}/kpi`. `v_assignment_kpi`·`v_assignment_issue` 기준 이수·채점 상태 분해·판정·발급 이력 (FR-070, FR-071)
- [X] T114 [US6] [API] `backend/src/modules/m11-completion/judgment.service.ts`를 만든다. `POST /assignments/{id}/approve`로 수료 판정과 재판정. data-model.md 판정 규칙 3조건, 적용 기준 `criteria_id` 참조, 미충족 항목(`judgment_unmet_item`)과 G8, 일괄 판정 지원. 수료 판정 뒤 점수 변경은 재판정 대상으로 작업 목록에 표시만 하고 발급된 수료증은 자동 회수·취소하지 않고 상태도 바꾸지 않으며, 재판정이 미충족이면 배정 표와 HR 작업 목록에 '재판정 결과 미충족' 글자 표시만 남긴다 (FR-072, FR-073, FR-075, FR-076)
- [X] T115 [P] [US6] [API] `backend/src/modules/m11-completion/criteria.service.ts`를 만든다. `GET /completion-criteria`(현재 기준과 출처) (FR-076)
- [X] T116 [US6] [API] `backend/src/modules/m12-certificate/certificate.service.ts`를 만든다. `POST /certificates/dispatch`로 발급과 재시도. G8·G9 서비스 강제, 시도마다 `certificate_issue` 기록, 무응답은 실패 기록, 멱등성으로 중복 발급 방지, 일괄 발급 지원 (R11)
- [X] T117 [US6] [FE] `frontend/src/pages/S6Completion.vue`를 만든다 (`/curricula/:id/completion`, hr). 표만 표시(차트 없음), 버튼에 대상 인원 표시, 미충족 항목과 G8·G9 블록, 추가 실습 요청·재판정·재시도, 수료 처리 완료 활성 조건(재시도 대상·발급 대기자 없음, 발급 완료 1명 이상) (FR-075)
- [ ] T118 [P] [US6] [FE] `frontend/tests/e2e/completion.spec.ts`를 만든다. quickstart 15, 16, 17

**Checkpoint**: 전 스토리가 독립적으로 동작한다.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [ ] T119 [P] [API] `backend/tests/contract/gates_all.test.ts`를 만든다. G0~G9 전수 시험. 각 게이트마다 조건 미충족 상태에서 막힌 행위가 완료되는 경우 0건과 해제 우회 수단 없음을 단언한다 (SC-002, 원칙 II)
- [ ] T120 [P] [API] `backend/tests/contract/no_raw_values_full.test.ts`를 확장한다. 모든 스토리 흐름 뒤 DB·로그·`llm_transmission`·API 응답에서 시드 표식 값 전수 검색 (SC-003, 원칙 III)
- [ ] T121 [P] [API] `backend/tests/contract/no_ai_text_without_citation.test.ts`를 만든다. 불일치·장애 조건에서 AI 교정 문장이 응답에 나가지 않음 (SC-004, 원칙 I)
- [ ] T122 [P] [API] `backend/tests/contract/openapi_conformance.test.ts`를 만든다. 구현 라우트 전부가 `contracts/openapi.yaml`과 일치하는지 확인한다
- [ ] T123 [P] [공통] 접근성 점검. 모든 화면에서 비활성 버튼 사유의 키보드·스크린리더 확인, 게이트 발동 시 포커스 이동과 안내, 글자 배지 (FR-042, FR-081, FR-085)
- [X] T124 [P] [FE] `frontend/src/` 전체에서 토스트·강제 승인·면책 문구·재실습 남은 횟수·KPI 차트가 없는지 검색하는 시험을 `frontend/tests/unit/forbidden_ui.test.ts`에 만든다 (ui-routes.md 공통 규칙)
- [X] T125 [P] [API] 수치 출처 점검 스크립트 `backend/tests/unit/config_numbers.test.ts`를 만든다. 운영 설정 수치(30초, 50명, 80%, 무동작 30분, 보존 3년)가 spec.md 수치 출처 기록과 일치하고 출처 없는 기본값이 없음을 확인한다 (원칙 IV)
- [X] T126 [P] [FE] `frontend/src/pages/A1LlmAdmin.vue`를 만든다 (`/admin/llm`, security·it). AI 공급원 보안성 검토 현황 표시와 결과 입력(보안 담당자만 입력 활성, IT 담당자는 현황 조회만, 전송 기록 열람은 보안 담당자만). 신규 화면이므로 SD_05 패턴과 C1~C6만 사용 (FR-055, FR-084). T077·T078 이후
- [X] T139 [API] `backend/src/modules/m01-identity/retention.job.ts`와 각 소유 모듈의 비식별화 함수(M08 입력값·M09 질문 자유 텍스트)를 만든다. 배정 종료 후 `RETENTION_YEARS`년이 지나면 신입사원 식별 정보(이름·계정·자유 입력)를 비식별 값으로 바꾸고 모듈은 자기 테이블만 쓴다. 수료 판정·발급 이력·감사 기록(`llm_transmission`, `gate_event`, `user_role_audit`)은 대상에서 제외한다 (A12)
- [ ] T140 [P] [API] `backend/tests/contract/retention.test.ts`를 만든다(주입 시계). 3년 미만은 변경 없음, 경과 후 식별 정보 비식별화, 제외 대상 불변, 비식별화 뒤에도 판정·집계 값이 같음 (A12)
- [ ] T127 [DB] `backend/tests/schema/team_db_precheck.ts`를 만든다. 팀 DB 적용 전 버전·트리거 생성 권한·빈 DB 여부 점검 (R4). 실제 적용은 소유자 확인 후에만
- [ ] T128 [공통] quickstart.md 수동 시나리오 1~24와 헌장 점검 I~IV를 모두 실행해 결과를 기록한다
- [ ] T129 [공통] 배포 확인(서버 접근 자료 수령 후). `p14.sumzip.com` HTTPS, `/api/v1/me` 401, 시험용 인증이면 시험용 표시와 Nginx 접근 제한 (quickstart 배포 확인)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 의존 없음
- **Foundational (Phase 2)**: Setup 이후. **모든 스토리를 막는다**
- **US3, US2 (Phase 3, 4)**: Foundational 이후. 서로 독립이라 병렬 가능
- **US1 (Phase 5)**: Foundational 이후. 시드(T038, T058, T070)만 있으면 US2·US3 화면을 기다리지 않는다. 시드 작업 T058과 T070은 US3·US2의 코드가 아니라 데이터 작업이므로 T038 이후 먼저 수행해도 된다
- **US4 (Phase 6)**: US1의 실습·피드백과 M14 게이트웨이에 의존한다 (T075, T079, T081)
- **US7 (Phase 7)**: US4의 채점·이의에 의존한다 (T090, T092)
- **US5 (Phase 8)**: Foundational과 게시 판(US2 또는 시드)에 의존한다. US1~US4와 독립적으로 시험 가능
- **US6 (Phase 9)**: US4, US7, US5에 의존한다 (채점·확정·배정이 판정 입력)
- **Polish (Phase 10)**: 원하는 스토리가 끝난 뒤

### Within Each Story

- 시험을 먼저 쓰고 실패를 확인한 뒤 구현한다
- 마이그레이션(모델) → 서비스 → 라우터 → 화면 → e2e
- 게이트는 서비스와 DB 제약 양쪽에서 강제한다

### 주요 작업 간 의존

- T130은 Phase 2 최우선 작업이며 T011·T012·T035·T133의 기준이다
- T131·T132 → T100, T141 (지연 계산)
- T133 → T136, T134
- T139는 T012(`user_role`·감사 컬럼)와 M08·M09 서비스 이후
- T010 → T011 → T012 → T013 → T014 (마이그레이션 번호 순서)
- T016 → T017, T018
- T029 → T052 이후 모든 게이트 사용 서비스
- T075 → T083, T090 (AI 전송은 M14 단일 지점)
- T099는 T090, T092 이후
- T114는 T113과 T099 이후

## Parallel Opportunities

- Setup의 T003~T008
- Foundational의 T015~T018, T020~T023, T025~T028, T036~T038, T039~T042
- US3와 US2 전체를 서로 병렬로 진행
- 각 스토리의 시험 작업(`[P]` 표시)은 서로 병렬

### Parallel Example: User Story 1

```text
# 시험 4개를 함께:
Task: "T071 backend/tests/contract/practice_g4.test.ts"
Task: "T072 backend/tests/contract/feedback_g5.test.ts"
Task: "T073 backend/tests/contract/llm_gateway.test.ts"
Task: "T074 backend/tests/schema/llm_transmission.test.ts"

# 독립 구현 작업을 함께:
Task: "T076 sensitive-check.ts"
Task: "T077 provider-review.service.ts"
Task: "T078 transmissions.router.ts"
Task: "T082 sandbox-error.service.ts"
```

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup → Phase 2 Foundational
2. 시드(T038, T058, T070)로 게시 시나리오와 탑재 데이터를 준비
3. Phase 5 User Story 1
4. **멈추고 검증**: quickstart 3, 4, 5와 헌장 점검 I, III
5. 파일럿 시연 가능

### Incremental Delivery

1. Setup + Foundational → 기반 완료
2. US3 → US2 (콘텐츠 경로. 시드를 실제 기능으로 대체)
3. US1 → MVP
4. US4 → US7 (채점·확정 경로)
5. US5 → US6 (운영 마감)
6. Polish: 게이트 전수·민감 값 전수 검색·접근성

## Notes

- 외부 자료가 없어도 시험용 어댑터로 전 기능을 검증한다. 보류되는 것: 배포(서버 접근), 팀 DB 적용, 실제 SSO, 실제 AI, 실제 수료증 발급, 실제 콘텐츠, 실제 원본 반입 (plan.md 착수 전 필요 자료)
- 원본 파일 크기 상한은 자료가 없으므로 설정 전에는 원본 반입 기능을 끈다 (T005, T019)
- `design/` 원본은 수정하지 않는다
- 작업마다 또는 논리적 묶음마다 커밋한다
