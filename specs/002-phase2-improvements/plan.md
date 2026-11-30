# Implementation Plan: 디지털 사수 온보딩 시뮬레이터 2차 개선

**Branch**: `002-phase2-improvements` (스크립트가 브랜치를 만들지 않아 현재 작업 브랜치는 `main`) | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-phase2-improvements/spec.md`, `design/2차 요구사항.md`(R2-1~R2-10), 1차 산출물(`specs/001-digital-sasu-onboarding/`), 현재 구현 코드

## Summary

1차 서비스(`p14.sumzip.com`)의 모의 실습·채점 흐름을 그대로 두고, 신입사원이 **오답 이유·현재 위치·다음 행동**을 화면만으로 알 수 있게 고친다. 시험용 장치는 학습자에게서 떼어 낸다.

기술 접근의 핵심은 다섯 가지다.
1. **판정 단일화**: 정답·오답을 채점 규칙 함수 하나(`ruleCorrect`)에서 읽을 때 계산한다. 피드백·진행 표시·채점이 같은 판정을 쓴다(research P2-R1).
2. **세 줄 피드백**: '내 답'은 서버가 만든 사실이다. '조문 기준'·'차이'는 전문가 해설을 우선 쓰고, 없으면 근거 검증을 통과한 AI 문장을 쓴다. 출처를 기록하고 표시한다(P2-R2·R3).
3. **시험 모드**: 시험 환경에서만 관리자·IT에 실습·시험 권한을 준다. 시험 실습은 표시하고 판정·큐·집계에서 뺀다(P2-R6).
4. **저작 데이터 보강**: 대상 레코드, 재표시 항목, 해설, 평가 기준 항목을 판에 고정되는 데이터로 더한다(P2-R7·R9).
5. **화면 다듬기**: 클론 입력 편의, 오류 표시 시점, 문구, 첫 화면, 접근성. 프런트엔드 공통 컴포넌트를 고쳐 일괄 적용한다(P2-R10~R14).

**기존 코드·테이블을 고쳐 쓴다.** 새 경로(API·화면)는 없다. 테이블은 NULL 허용·기본값 컬럼 추가와 새 테이블 5개뿐이며, 기존 컬럼 삭제·변경은 없다. 기존 데이터는 그대로 1차 동작을 뜻하도록 설계했고, 보존 절차는 [data-model.md §4](./data-model.md)에 있다.

## Technical Context

**Language/Version**: TypeScript 5.x, Node.js 20+(1차와 같음, `backend/package.json` engines `>=20`)

**Primary Dependencies**: 1차와 같다. 새 의존성은 없다.
- 프런트엔드: Vue 3(Composition API), Vite, Pinia, Vue Router
- 백엔드: Express 4, mysql2 3(ORM 없이 SQL)

**Storage**: MariaDB(현재 운영 DB는 이 PC의 프로젝트 전용 인스턴스, `check_project.sh`가 관리, 포트 13314, Homebrew `mariadb@12.0`). 2차 마이그레이션 `010~013`을 1차 러너로 적용한다. 사용자가 지정한 팀 DB `ABC9pioneer14`로 옮길지는 소유자 확인 사항이다(research P2-R15). 접속 정보는 `.env`에만 둔다.

**Testing**: 1차 체계를 그대로 쓴다. 2차 시험은 quickstart의 V2-·C2-·E2- 표다.
- Vitest: 단위·스키마·계약(`backend/tests/{unit,schema,contract}`)
- Playwright: `frontend/tests/e2e`. 현재 비어 있으며 2차에서 처음 채운다
- 경계 검사: `backend/tests/lint/boundaries.ts`(2차에서 금지어 검사 추가)

**Target Platform**: 1차와 같다.
- 도메인 `p14.sumzip.com`, 프런트엔드 9514, 백엔드 9534
- 호스트 nginx가 이 PC로 전달하고, 프런트엔드(vite)가 `/api/v1`을 백엔드로 프록시한다
- 프로세스는 pm2(`p14-frontend`, `p14-backend`)로 관리한다
- `deploy/`의 Docker 구성은 1차 그대로 두고 2차에서 바꾸지 않는다

**Project Type**: 웹 애플리케이션(프런트엔드 + 백엔드), 1차 모듈러 모놀리스(M01~M14)

**Performance Goals**: 1차 SC-006(95%가 30초 안), SC-017(중앙값 10초)을 유지한다. 2차는 AI 응답 필드만 늘리고 호출 수는 늘리지 않는다(단계 제출 1회 = 호출 1회 유지). 새 수치 목표는 두지 않는다(헌장 원칙 IV).

**Constraints**: 헌장 원칙 I~IV. 1차 단일 쓰기 소유·의존 순환 금지. 게시 판 불변(트리거). 원본 민감 값 미저장. 운영 환경에서 시험용 AI·인증 금지(1차 설정 검사).

**Scale/Scope**: 사용자 스토리 7개, 기능 요구사항 53개(FR-201~303), 깨지면 안 되는 조건 24개(RG-01~24).
- 화면 수정 10개, 공통 컴포넌트 5개
- 백엔드 모듈 수정: M01(권한), M06, M08, M09, M10, M13(집계)
- 테이블: 컬럼 추가 6개 테이블, 새 테이블 5개, 새 뷰 1개, 뷰 변경 4개 이상, 트리거 변경·추가

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 원칙 | 확인 질문 | 설계 전 | 설계 후 | 충족 방법 |
|---|---|---|---|---|
| I 근거 조문 | 근거 없이 도달하는 교정·감점 문장이 있는가? | 통과(조건부) | 통과 | AI 출처 '조문 기준'·'차이'·질문 답변은 `v_feedback_display`에서 `outcome='matched'`일 때만 나간다. 전문가 해설·기준 요약은 저장 때 연결 조문 번호를 서비스와 트리거가 검사하고, 게시 때 다시 검사한다(P2-R3). 서술 감점 사유는 등록된 평가 기준 항목만 가리킨다(P2-R9). '내 답'은 교정이 아닌 제출 사실이다 |
| II 게이트 우회 | 시험 메뉴·새 권한이 우회 경로가 되는가? | 확인 필요 | 통과 | 시험 메뉴는 AI 응답 모양만 바꾸고 판정(FR-201)과 게이트 조건은 바꾸지 않는다(C2-02). 시험 권한은 운영에서 생길 수 없다(설정 검사). 모드 지정은 서버가 권한으로 강제한다(C2-01). 새 해제 API는 없다 |
| III 원본 민감 값 | 새로 보이거나 보내는 값에 원본이 섞일 자리가 있는가? | 통과 | 통과 | 재표시 항목·대상 레코드·계산 과정은 탑재 변환 값(`v_loaded_value`)만 쓴다. AI payload 범위는 1차 FR-055 그대로이고 질문 민감 점검도 그대로다. 백업 덤프는 변환 값만 담는다 |
| IV 수치 출처 | 새 수치에 출처가 있는가? | 통과 | 통과 | 아래 표. 수료 기준값은 `completion_criteria`(소유자 결정)에서 읽고 화면에 고정하지 않는다. 시험 결과는 '시험 모드'로 표시하고 판정·집계와 분리한다 |

**이 계획에 쓰인 수치**

| 수치 | 출처 |
|---|---|
| 포트 9514·9534, 도메인 | 사용자 지시(2026-11-30), 1차 plan(2026-11-18 소유자 지시) |
| 수료 기준 80% | 1차 spec Clarifications 2026-11-07(소유자 결정), DB `completion_criteria` |
| 30초·10초·90%·4.0점 | 1차 spec 수치 출처 기록(소유자 결정) |
| 텍스트 길이 상한(해설 1000자, 항목 300자 등) | 입력 형식 제약. 헌장 '적용 경계'에 따라 근거 규칙(기존 컬럼 상한 `VARCHAR(4000)` 이내, 화면 한 줄~몇 줄 분량)과 함께 둔다 |
| WCAG 2.1 AA 대비 | 준수 표준 |

## Project Structure

### Documentation (this feature)

```text
specs/002-phase2-improvements/
├── spec.md               # /speckit.specify (Clarifications 2026-11-30 반영)
├── plan.md               # 이 파일
├── research.md           # P2-R1~R15
├── data-model.md         # 테이블 변경·마이그레이션·데이터 보존 절차
├── quickstart.md         # 검증 절차(V2-·C2-·E2- 시험, 수동 시나리오 16개)
├── contracts/
│   ├── openapi-delta.yaml  # 1차 API 대비 변경분(필드 추가만)
│   └── ui-changes.md       # 화면별 변경, 문구 표
├── checklists/requirements.md
└── tasks.md              # /speckit.tasks 산출물(이 명령에서는 만들지 않음)
```

### Source Code (repository root) — 고치는 파일

```text
backend/
├── migrations/
│   ├── 010_phase2_columns.sql        # 신규
│   ├── 011_phase2_tables.sql         # 신규
│   ├── 012_phase2_views.sql          # 신규
│   ├── 013_phase2_triggers.sql       # 신규
│   └── tools/snapshot.ts             # 신규: 적용 전후 행 수·뷰 비교(조회만)
├── seeds/scenarios.ts                # 2차 정보가 든 새 판 추가(기존 판 불변)
├── src/
│   ├── platform/rbac.ts              # effectivePermissions(role): 시험 환경 한정 권한, test.llm.mode
│   ├── platform/session.ts           # 권한 판단을 effectivePermissions 로 (requirePermission)
│   ├── adapters/llm/index.ts         # AnalyzeResult·NarrativeResult 확장, 시험용 AI 결정적 문장
│   └── modules/
│       ├── m06-authoring/authoring.router.ts, version.read.ts   # 2차 저작 필드, 게시 조건 3종, 문구
│       ├── m08-practice/practice.router.ts                      # verdict, 대상·재표시, recordNo, llmMode 권한, test_mode, 문구
│       ├── m09-feedback/feedback.service.ts                     # 세 줄 조립, 질문 분리, nextAction 마지막 단계
│       ├── m10-grading/grading.service.ts, grading.router.ts    # 항목 기반 서술 사유, 기준 대비 응답, 확정 항목
│       ├── m13-evidence/dashboard.router.ts, evidence.router.ts # 권한표 시험 표시, 집계 test_mode 제외 확인
│       └── m14-llm-gateway/gateway.service.ts                   # CITE_CONSTRAINT 에 판정 금지·계산 과정 지시 추가
└── tests/
    ├── schema/phase2.test.ts         # V2-01~05
    ├── contract/phase2.test.ts       # C2-01~08
    ├── unit/feedback_lines.test.ts   # 세 줄 조립·출처 규칙
    └── lint/boundaries.ts            # 쓰기 소유 2차 항목, 금지어 '종단'

frontend/
├── src/
│   ├── pages/  D0Dashboard.vue, S4Practice.vue, S5AGradingResult.vue, S2Authoring.vue, E1ExpertDetail.vue
│   ├── components/  ProgressRail.vue, ReasonButton.vue, ClauseDrawer.vue, CiteChip.vue, LoginDialog.vue
│   ├── clone/CloneFrame.vue
│   ├── stores/session.ts             # openLogin(trigger), 유효 권한·testEnvironment
│   └── api/labels.ts                 # 새 상태 라벨
└── tests/e2e/phase2.spec.ts          # E2-01~04 (Playwright, 처음 추가)

.gitignore                            # backups/ 추가
```

**Structure Decision**: 1차 구조를 그대로 쓴다. 새 모듈·새 경로 없이 기존 모듈의 쓰기 소유 범위 안에서 고친다(data-model.md §5). 공통 동작(사유 표시, 진행 표시, 조문 패널)은 공통 컴포넌트에서 고쳐 모든 화면에 함께 적용한다.

## 요구사항별 구현 범위

| 스토리 | R2 | FR | 백엔드 | 프런트엔드 | 테이블 |
|---|---|---|---|---|---|
| 공통 판정 | R2-2·3·4 | 201·202 | M08 `verdict`, M09·M10 `ruleCorrect` 공유 | — | 없음 |
| US1 오답 이유·위치 | R2-2 | 221~227 | M09 세 줄 조립, M14 지시, LLM 어댑터 | S4 디지털 사수 패널 | `feedback_turn` 컬럼, `scenario_step.criterion_summary`, `step_choice.explanation_text`, `step_field_explanation` |
| US1 | R2-3 | 231~235 | M09 질문 분리, 어댑터 `answer` | S4 질문 턴 | `feedback_turn.answer_text`, `v_feedback_display` |
| US1 | R2-4 | 241~245 | M08 `verdict` | ProgressRail, S4 | 없음 |
| US2 문제 연속성 | R2-5 | 251~255 | M06 저작 필드, M08 대상·재표시·recordNo, M09 대상 불일치 문구 | S4, S2 | `scenario_mission.target_record_no`, `step_recall_field`, `step_attempt.record_no` |
| US3 결과 이해 | R2-6 | 261~268 | M10 기준 대비 응답, 항목 기반 사유, 확정 항목 | S5-A, S2, E1 상세 | `rubric_criterion`, `grading_missing_criterion`, `resolution_missing_criterion`, `v_run_objective_rate` |
| US4 입력 폼 | R2-7 | 271~275 | 없음(서버 검증 유지) | CloneFrame | 없음 |
| US4 | R2-8 | 281~284 | M08·M06 문구, M09 마지막 단계 다음 행동 | ReasonButton, S4 | 없음 |
| US5 첫 화면 | R2-9 | 291~294 | 없음 | D0, LoginDialog, session store | 없음 |
| US6 시험 메뉴 | R2-1 | 211~215 | rbac `effectivePermissions`, M08 llmMode 권한·test_mode, 집계 뷰 | S4 메뉴 조건, '시험 모드' 배지 | `practice_run.test_mode`, `feedback_turn.test_llm_mode`, 뷰 재생성 |
| US7 접근성 | R2-10 | 301~303 | 없음 | S4 선택지, ClauseDrawer, CiteChip | 없음 |

## 구현 순서

각 단계 끝에 1차 회귀 시험(RG-24)과 해당 단계의 2차 시험을 함께 돌린다.

1. **기반**: 마이그레이션 010~013과 `snapshot.ts`, 스키마 시험 V2-01~05. 로컬 일회용 DB에서 1차 시드 → 마이그레이션 → 비교를 먼저 검증한다.
2. **판정 단일화와 시험 모드**: `ruleCorrect` 공유, `verdict`, `effectivePermissions`, llmMode 서버 강제, `test_mode`와 집계 제외(C2-01·02·08, V2-05). 이후 모든 시험이 이 판정을 기준으로 삼으므로 먼저 한다.
3. **피드백**: 세 줄 조립, 질문 분리, 다음 행동 문구, 어댑터 확장, S4 패널(C2-03~06).
4. **진행 표시·오류 시점·문구**: ProgressRail, ReasonButton, 금지어 검사(E2-03).
5. **문제 연속성**: 저작 필드(S2), 대상·재표시(S4), 2차 시드 판.
6. **결과 화면**: 기준 대비, 항목 기반 사유, 전문가 확정 항목(C2-07).
7. **클론 입력 폼·접근성·첫 화면**: CloneFrame, 선택지, ClauseDrawer, D0·LoginDialog(E2-01·02·04). 시작 버튼은 P2-R13의 재현 시험을 먼저 쓴다.
8. **배포**: data-model.md §4.2 절차(백업 → 스냅숏 → 마이그레이션 → 비교 → `./check_project.sh restart`·`verify`) → quickstart 수동 시나리오 → 1차 quickstart 전체 재실행.

P1 스토리(US1·US2)는 2~5단계에서 끝나므로, 그 시점에 먼저 배포할 수 있다. 마이그레이션은 1단계에 한꺼번에 들어가지만, 새 컬럼·테이블이 비어 있으면 1차 동작이므로 부분 배포해도 안전하다.

## 설계 이탈 기록

헌장 위반은 없다. 1차 명세·설계와 달라지는 점만 적는다.

| 이탈 | 이유 | 더 단순한 대안을 버린 이유 |
|---|---|---|
| 1차 FR-046 예외(입력 편의 장치) | R2-7: 칸 밀림·뒤늦은 숫자 오류가 학습 결과를 왜곡한다 | 실제 프로그램 그대로 두면 2차 요구를 충족하지 못한다. 검증 규칙·오류 원문·서버 재검증은 유지한다 |
| 1차 FR-042 표시 모양을 시도 전·후로 나눔 | R2-8: 시도 전 빨간 오류가 혼란을 준다 | 사유를 숨기면 FR-042(사유를 늘 글자로) 위반이다. 모양만 바꾼다 |
| 1차 RBAC 표에 환경 조건 권한 추가 | Clarifications: 시험 환경 한정으로 관리자·IT 실습 | 별도 역할·화면은 작업량이 크다. 운영에서는 설정 검사로 권한이 생길 수 없다 |
| 전문가 해설은 AI 장애 때도 표시(FR-224 문장 조정) | 저장 시점 근거 검증으로 원칙 I을 충족한다(P2-R3) | AI 성공 때만 보이면 장애 때 사람이 쓴 교정까지 사라진다 |
| `feedback_turn.is_correct`를 화면 판정에 쓰지 않음 | FR-201: 판정은 규칙 하나로 | 컬럼을 지우면 과거 감사 자료가 사라지므로 남긴다 |
| 1차 FR-022·023 보완(저작 필드, 게시 조건 3종) | Clarifications: 전문가 지정·해설 우선 | 추정 방식은 Clarifications에서 선택되지 않았다 |

## 착수 전 필요 자료와 확인

| 항목 | 확인 주체 | 막히는 것 |
|---|---|---|
| 배포 DB: 지금 운영 중인 프로젝트 전용 DB에 적용할지, 팀 DB `ABC9pioneer14`로 옮길지(research P2-R15) | 프로젝트 소유자 | 팀 DB 이전. 현재 DB 적용은 막히지 않는다 |
| 2차 배포 시점(앱 정지 시간)과 백업 보관 위치 | 프로젝트 소유자 | 운영 DB 마이그레이션 |
| 시드 판의 해설·평가 기준 항목 문구(PAY-3.1 일할 계산 등) | 현업 전문가(없으면 시험용 표시 문구) | 실제 콘텐츠 품질. 시험은 시험용 문구로 진행 |
| 스크린리더 수동 시험 환경(VoiceOver·NVDA) | 시험 담당 | FR-301 수동 확인 |
| 원본 피드백 '25','26'·닫기 잘림·시작 버튼 장애의 재현 브라우저 정보 | 보고자 | 원인 확정(수정과 회귀 시험은 진행 가능) |

## Complexity Tracking

헌장 위반이 없어 기록할 항목이 없다.
