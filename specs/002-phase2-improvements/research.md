# Research: 2차 개선 (002-phase2-improvements)

2차 명세의 요구사항을 기존 코드·테이블에 어떻게 얹을지 정한 결정 기록이다. 형식: **Decision / Rationale / Alternatives considered**. 1차 결정(R1~R8, `specs/001-digital-sasu-onboarding/research.md`)은 그대로 유효하고, 여기서는 2차에 새로 필요한 결정만 다룬다(번호 P2-R1~).

## P2-R1. 정답·오답 판정의 단일 출처 (FR-201)

- **Decision**: 분기·입력 폼 단계의 정답·오답은 채점이 이미 쓰는 규칙 함수 `ruleCorrect`(M09 `feedback.service.ts`, M10 `grading.service.ts`가 공유)로 **읽을 때 계산**한다. 단계 상태는 `pathAttempts`와 같은 기준(단계별 최신 정상 제출)으로 구한다. 새 컬럼을 두지 않는다. 판정 결과는 `GET /runs/{runId}` 응답의 `steps[stepId].verdict`(`correct`·`incorrect`·`submitted`)로 내보낸다. 모범 답안이 없는 객관 단계와 서술 단계는 `submitted`다.
- **Rationale**: 채점과 같은 함수, 같은 제출 기준을 쓰면 피드백·진행 표시·채점이 어긋날 수 없다(SC-203). 저장하지 않으므로 기존 제출 시도를 백필할 일이 없고, 판정 규칙이 하나뿐이다.
- **Alternatives considered**:
  - `step_attempt`에 `rule_correct` 컬럼 추가: 기존 행 백필이 필요하고, 판정 규칙이 바뀌면 저장값과 채점이 갈라질 수 있다.
  - AI 응답의 `isCorrect` 사용(현재): AI 모드·장애에 따라 판정이 바뀌어 FR-201·215 위반이다.
- **후속 처리**: `feedback_turn.is_correct`는 감사용 원자료로 남겨 두고 화면 판정에는 쓰지 않는다. `v_feedback_display.is_correct_shown`은 `turn_kind='submission'`일 때만 값을 내도록 바꾼다(추가 질문 판정 문구 제거, FR-231).

## P2-R2. 오답 피드백 세 줄의 구성과 출처 (FR-221~227)

- **Decision**:
  - **'내 답'**: 서버가 제출 기록에서 만든다(분기: 고른 선택지 문구, 입력 폼: `wrongFields`의 칸 이름과 입력값). 제출 사실이므로 AI 상태와 무관하게 표시한다.
  - **'조문 기준'**: 단계의 **기준 요약**(`scenario_step.criterion_summary`, 전문가 입력, 연결 조문 번호 필수)이 있으면 그것을 쓴다. 없으면 AI 응답의 `criterion`을 쓴다.
  - **'차이'**: 선택지별 해설(`step_choice.explanation_text`) 또는 입력 칸별 해설(`step_field_explanation`)이 있으면 그것을 쓴다. 없으면 AI 응답의 `gap`을 쓴다. 입력 폼에서 틀린 칸이 여럿이면 칸별 해설을 이어 붙인다.
  - 각 줄의 출처를 `expert`·`ai`로 기록하고 화면에 '전문가 해설'·'AI 생성'으로 보인다.
- **Rationale**: Clarifications 2026-11-30에서 "전문가 해설 우선, 없으면 AI"로 정해졌다. '조문 기준'은 단계마다 하나로 충분하므로 단계 단위, '차이'는 답에 따라 달라지므로 선택지·칸 단위로 둔다.
- **Alternatives considered**: 세 줄 모두 선택지 단위 해설(입력 부담이 커서 해설이 비어 있게 됨). 세 줄 모두 AI(Clarifications와 다름).

## P2-R3. 전문가 해설과 근거 검증의 관계 (FR-224, 헌장 원칙 I)

- **Decision**: 전문가 해설·기준 요약은 **저장 시점**에 근거를 검증한다. 본문에 그 단계의 연결 조문 번호가 1개 이상 들어 있어야 저장되며, 서비스와 DB 트리거 두 층에서 강제한다. 이렇게 검증된 전문가 출처 줄은 AI 응답이 G5·시간 초과·장애여도 표시한다. AI 출처 줄은 1차 FR-052대로 응답의 인용이 검증을 통과(`outcome='matched'`)할 때만 표시한다.
- **Rationale**: 원칙 I이 막는 것은 "근거와 대조되지 않은 AI 문장"이다. 전문가 해설은 판에 고정되고 연결 조문을 품은 저작물이어서 채점 기준(Rubric)과 같은 지위다. AI 장애 때도 사람이 쓴 교정은 보여야 SC-005(장애 시에도 실습 계속)와 학습 가치가 함께 선다.
- **명세 반영**: FR-224 문장을 "AI가 만든 '조문 기준'·'차이'는 …"으로 좁히고, 전문가 출처는 저장 시 검증한다는 문장을 덧붙인다(spec.md 갱신, 이 계획과 함께 반영).
- **Alternatives considered**: 전문가 해설도 AI 성공 때만 표시(장애 때 교정이 사라져 이점이 없음). 조문 번호 검사 없이 저장(원칙 I 위반 소지).

## P2-R4. AI 응답 형식 확장과 추가 질문 분리 (FR-223, FR-231~235)

- **Decision**: 어댑터 계약 `AnalyzeResult`를 넓힌다.
  - 제출 분석: `{ citations, isCorrect, criterion?, gap?, nextAction }`. 기존 `guide`는 `gap`의 하위 호환 별칭으로 1회 유지한다.
  - 추가 질문: `{ citations, answer, nextAction? }`이고 `isCorrect`가 없다. 서버는 질문 턴의 `is_correct`를 NULL로 저장한다.
  - 전송 payload의 `constraint`에 다음 지시를 더한다: "판정을 말하지 말 것", "질문이 계산을 물으면 계산식과 제공된 값으로 계산 과정을 보일 것". payload의 데이터 범위(변환 값·조문·제출·질문)는 1차 FR-055 그대로다.
  - 시험용 AI(`testLlm`)는 결정적 문장을 만든다. `criterion`은 첫 연결 조문 코드와 본문 첫 문장, `gap`은 상황 문장의 날짜·금액 값과 조문 코드를 쓴다. 질문에 "계산"·"식"이 들어 있으면 `answer`에 시드 조문의 계산식과 데이터셋 값을 넣은 계산 과정을 쓴다. 조문 본문을 잘라 붙이는 현재 방식은 없앤다.
- **Rationale**: 질문 응답에서 판정 필드를 없애면 "기준에 맞게 처리했습니다" 버그(R2-3)가 구조적으로 재발하지 않는다. 시험용 AI가 결정적이어야 계약 시험이 안정된다.
- **Alternatives considered**: 화면에서만 질문 턴의 판정을 숨김(서버 기록에는 모순이 남고, 다른 소비처에서 재발 가능).

## P2-R5. '다음 행동' 문구의 마지막 단계 처리 (FR-284)

- **Decision**: 단계 제출 뒤 실습의 진행이 `complete`(마지막 단계까지 제출)이면 서버가 표시용 '다음 행동'을 시스템 문구 "최종 제출로 채점을 받으세요"로 정한다. AI의 `nextAction`은 원자료로만 저장한다. 표시 규칙은 `v_feedback_display`가 아니라 M09 `turnView`에서 정한다. 진행 상태는 실습 단위라 뷰에서 계산하면 비싸기 때문이다.
- **Rationale**: 마지막 단계 여부는 시스템이 아는 사실이라 AI에 맡길 이유가 없다.

## P2-R6. 시험 모드: 권한·기록·집계 분리 (FR-211~215, Clarifications)

- **Decision**:
  - **권한**: `rbac.ts`의 `MATRIX`는 그대로 두고 `effectivePermissions(role)`을 둔다. 시험용 AI가 켜진 환경(`config.testLlm`)에서만 `admin`·`it`에 `practice.run`, `result.own.read`, `test.llm.mode`(신규)를 더한다. 신입사원에게는 `test.llm.mode`를 절대 주지 않는다. 대시보드 권한표도 이 함수를 써서 "시험 환경 한정" 표시와 함께 보인다.
  - **서버 강제**: `practice.router.ts`의 `llmMode()`가 활성 역할의 `test.llm.mode` 권한을 확인한다. 권한이 없으면 지정을 버린다(FR-212).
  - **기록**: `practice_run.test_mode`(신규, 기본 FALSE)를 둔다. 시험 권한 역할이 시작한 실습은 TRUE다. 응답 모드를 지정한 턴은 `feedback_turn.test_llm_mode`에 모드를 남긴다.
  - **집계 제외**: `v_judgment_target_run`에 `r.test_mode = FALSE`를 넣는다. 그러면 득점률·수료 판정에서 빠진다. 전문가 검토 큐, 관리자 채점 관리, HR 성과 집계, 게이트 현황 집계도 `test_mode=FALSE`만 센다. 시험 실습은 본인 결과 화면에만 '시험 모드'로 보인다.
  - **실습 대상**: 시험 권한 역할은 배정이 없어도 현재 게시 판 전체를 실습 목록에서 볼 수 있다(`assignment_id` NULL). 신입사원 목록 규칙(1차 FR-033)은 그대로다.
- **Rationale**: 운영(`APP_ENV=production`)에서는 1차 설정 검사가 시험용 AI를 켜지 못하게 막는다. 그래서 "시험 환경 한정"이 설정 하나로 보장되고 운영 권한표는 변하지 않는다. 시험 결과가 판정·큐에 섞이지 않아야 헌장 원칙 IV(시험 값 분리)가 지켜진다.
- **Alternatives considered**: 시험 전용 역할 신설(Clarifications에서 선택되지 않음). 별도 '시험 보기' 화면(작업량이 커서 선택되지 않음).

## P2-R7. 미션 대상 레코드와 재표시 항목 (FR-251~255)

- **Decision**:
  - `scenario_mission.target_record_no INTEGER NULL`(신규)을 둔다.
  - `step_recall_field(step_id, sort_no, dataset_field_name, label)`(신규)을 둔다. 단계 문제 문장 아래 "이 단계에 필요한 정보"로, 대상 레코드의 해당 필드 변환 값을 보인다.
  - 실습 화면은 입력 폼 단계를 열 때 `recIdx`를 대상 레코드 번호에 맞춘다. 실습은 시작한 판에 고정되므로 이어 하기 때도 같다.
  - 다른 레코드로 바꿔 제출하면 `step_attempt.record_no`(신규, NULL 허용)에 고른 레코드를 기록한다. 대상과 다르면 피드백의 '차이' 앞에 시스템 문구 "문제의 대상은 레코드 #n입니다"를 붙인다.
  - 게시 조건: 입력 폼 단계가 있는 미션에 `target_record_no`가 없으면 `warn` `NO_TARGET`이다. 대상 레코드 번호가 탑재 데이터셋 범위 밖이면 실습 시작 때 대상 안내 없이 1차 동작으로 떨어지고 안내 문구를 보인다.
- **Rationale**: Clarifications(전문가 지정, 미지정은 경고)를 그대로 따른다. 재표시 항목은 데이터셋 필드를 가리킬 뿐이라 변환 값만 노출된다(원칙 III).
- **Alternatives considered**: 문제 문장에서 인물 추정(선택되지 않음). 재표시 정보를 자유 문장으로 입력(값이 데이터셋과 어긋날 수 있음).

## P2-R8. 결과 화면의 수료 기준 대비 표시 (FR-261~265)

- **Decision**:
  - 뷰 `v_run_objective_rate(run_id, obtained, possible, rate_pct)`(신규)를 둔다. `v_objective_rate`와 같은 식을 배정과 무관하게 실습 단위로 계산한다. 미션 단위 득점률은 `gradingView`의 `objective`로 이미 있다.
  - `GET /mission-gradings/{id}` 응답에 `criteria { pct, decidedBy, decidedAt }`(현재 적용 `completion_criteria`)와 `rate { mission, scenario, scenarioComplete, verdict }`를 더한다. `verdict`는 `met`·`unmet`·`pending`이고, 미채점·보류·이의 대기·시나리오 미완이면 `pending`이다.
  - 화면 문구는 서버가 주는 숫자로만 만든다. 기준값을 프런트엔드에 고정하지 않는다(원칙 IV).
- **Rationale**: 수료 판정과 같은 식을 쓰면 SC-205(어긋남 0건)를 시험으로 확인할 수 있다. 배정이 없는 실습(시험 모드 등)도 표시할 수 있다.
- **검증**: 배정이 있는 실습에서 `v_run_objective_rate.rate_pct = v_objective_rate.rate_pct`인지 스키마 시험으로 확인한다.

## P2-R9. Rubric 평가 기준 항목과 서술 감점 사유 (FR-266~268)

- **Decision**:
  - `rubric_criterion(criterion_id, step_id, item_no, label)`(신규)을 둔다. 기존 `scenario_step.rubric_criteria` 문장은 그대로 두고 1차 동작(등록 여부 판단, G6)을 유지한다. 항목은 판에 고정된다(게시 판 불변 트리거).
  - 서술 평가 payload에 항목 목록을 넣고, 어댑터 결과 `NarrativeResult`에 `missingItems: number[]`를 더한다. 서버는 그 번호가 해당 단계의 항목인지 검증하고, 아니면 G7로 처리한다(1차의 배점·조문 검증과 같은 방식).
  - 빠진 항목은 `grading_missing_criterion(line_id, criterion_id)`(신규)에 저장해 역추적이 가능하게 한다(1차 FR-083). `deduction_reason`은 "빠진 기준: 항목1, 항목2 (조문코드)"로 만든다.
  - 항목이 없는 판의 서술 감점은 지금 문장에 "이 판은 평가 기준이 항목으로 나뉘어 있지 않습니다"를 덧붙인다.
  - 전문가 확정(1차 FR-063)의 사유 입력에는 항목 선택(복수)을 선택적으로 더한다. 사유 문장 필수 규칙은 그대로다.
- **Rationale**: 등록된 항목만 사유로 쓸 수 있어야 "지어낸 기준"이 없다(원칙 I·IV). 기존 컬럼을 그대로 두므로 기존 판·채점 데이터에 손대지 않는다.
- **Alternatives considered**: `rubric_criteria` 문장을 줄 단위로 나눠 항목으로 해석(기존 데이터 형식이 제각각이라 오판 위험). JSON 컬럼 하나(역추적·트리거 검증이 어려움).

## P2-R10. 클론 입력 폼 편의 장치 (FR-271~275)

- **Decision**: 프런트엔드 `CloneFrame.vue`만 고친다.
  - **오류 자리**: 칸마다 높이를 고정한 오류 줄을 늘 렌더링한다(빈 줄은 `aria-hidden`). `role="alert"`는 내용이 있을 때만 단다.
  - **숫자 칸**(`field_type='number'`): `beforeinput`·`input`·`paste`에서 숫자(음수 규칙이 있으면 앞자리 `-`, 소수 규칙이 있으면 `.`) 외 글자를 걸러 낸다. 걸러 낸 경우 칸 옆에 "숫자만 입력할 수 있습니다"를 보인다. 범위 검사는 `input` 때도 돌린다.
  - **날짜 칸**(`field_type='date'`): `<input type="date">`를 쓴다. 값은 브라우저 표준 `YYYY-MM-DD`라 기존 규칙 `E_DATE_FMT`와 같다. 키보드 입력도 지원한다.
  - 서버 검증(`validation.service.ts`)과 오류 코드·원문은 바꾸지 않는다.
- **Rationale**: 기존 필드 유형 정보만으로 충분해 테이블 변경이 없다. 서버 재검증이 남아 있으므로 편의 장치를 우회해도 G4가 막는다(RG-06).
- **Alternatives considered**: 입력 마스킹 라이브러리 도입(의존성 추가 대비 이득이 작음). 말풍선 방식(좁은 화면에서 가려지는 문제가 있어 고정 자리 방식을 택함).

## P2-R11. 오류 표시 시점 (FR-281·282)

- **Decision**: `ReasonButton`에 `attempted` 상태를 더한다. 시도 전에는 사유를 중립 안내 모양(`.why` 기본, 회색)으로, 사용자가 aria-disabled 버튼을 누른 뒤에는 오류 모양(`.why.err`)으로 보이고 원인 위치로 초점을 옮긴다. 단계를 바꾸면 `attempted`를 초기화한다. `aria-describedby` 연결은 1차 그대로다.
- **Rationale**: FR-042(사유를 늘 글자로)를 지키면서 시도 전 빨간 오류를 없애는 가장 작은 변경이다. 공통 컴포넌트를 고치므로 모든 화면에 일관되게 적용된다.

## P2-R12. 문구 일괄 교체 (FR-202, FR-283)

- **Decision**: 사용자 노출 문구에서 '종단'을 찾아 바꾼다(저작 화면의 '종단' 체크박스 라벨도 '마지막 단계'로). 대상은 화면 사유, 서버 거부 문구(`practice.router.ts`), 저작 게시 조건 문구(`authoring.router.ts`의 `BACKWARD`)다. 바꾼 뒤 `backend/tests/lint`에 금지어 검사(사용자 노출 문자열 리터럴 안의 '종단')를 더한다. 주석은 검사하지 않는다.
- **Rationale**: 같은 문구가 여러 경로에 있어 사람이 놓치기 쉽다. 금지어 검사를 두면 회귀를 CI에서 막는다.

## P2-R13. 첫 화면 시작 버튼 장애 (FR-291)

- **Decision**: 구현 첫 작업으로 배포 서비스에서 재현한다(Playwright로 `https://p14.sumzip.com` 열기, 버튼 클릭, `LoginDialog` 노출 확인). 코드상 의심 지점은 세 가지다.
  - (a) 배포된 프런트엔드 빌드가 최신 소스와 다를 가능성(pm2 `p14-frontend` 재빌드 여부)
  - (b) 버튼 클릭 직후 같은 클릭 이벤트가 열린 대화상자의 바깥 클릭(`@click.self`) 닫기로 이어질 가능성
  - (c) 라우터 가드의 `loginOpen` 처리와의 충돌
  
  원인과 관계없이 시작 버튼은 오른쪽 위 '로그인'과 같은 공통 함수 `openLogin(trigger)`를 쓰게 바꾼다. 닫힐 때 초점을 trigger로 돌리고, 회귀 e2e 시험을 더한다.
- **Rationale**: 원인이 확정되지 않았으므로 재현 시험을 먼저 두고, 수정 뒤 같은 시험으로 닫는다.
- **확인 결과 (2026-11-30, T049)**: 구현 착수 시점에 배포 서비스의 Vite 개발 서버(:9514)가 의존성 사전 번들 캐시 손상(로그 `file does not exist … node_modules/.vite/deps/…`)으로 요청에 응답하지 않았다(로컬·도메인 모두 HTTP 000). `./check_project.sh restart` 뒤에는 로컬과 `https://p14.sumzip.com` 모두에서 버튼이 로그인 창을 열었다. 원인은 (a)로 판단한다. 재발 방지로 `check_project.sh` 의 start·restart 가 프런트엔드를 띄우기 전에 `frontend/node_modules/.vite` 캐시를 지우게 했고, 두 버튼이 공통 `openLogin(trigger)`를 쓰며 여는 클릭이 바깥 클릭 닫기로 이어지지 않게(scrim mousedown 확인) 했다. 회귀 시험은 `frontend/tests/e2e/phase2_entry.spec.ts`.

## P2-R14. 접근성 (FR-301~303)

- **Decision**:
  - 분기 선택지는 `<input type="radio" :id>` + `<label :for>`로 명시 연결하고, 표시 문구 전체를 label 안에 둔다. `value`는 그대로 쓰되 접근 이름은 label에서 나온다. VoiceOver·NVDA 수동 시험과 Playwright `getByRole('radio', { name })` 시험을 함께 둔다.
  - `ClauseDrawer`는 머리글을 `position: sticky; top: 0`으로 고정하고, 패널 너비를 `min(100vw, 기존 너비)`로 제한한다. 본문만 스크롤한다. 닫힐 때 초점을 연 칩으로 돌리도록 `CiteChip`이 trigger 요소를 넘긴다.
- **Rationale**: 접근 이름 문제는 원인이 확정되지 않았더라도 명시 연결로 확실히 해결된다.

## P2-R15. 배포 대상 DB 확인 (사용자 지시와 현재 환경의 차이)

- **현황**: 사용자 지시는 "DB ABC9pioneer14"이다. 이는 `Intent-Plan.md`에 적힌 팀 DB 이름이다. 지금 `p14.sumzip.com`이 쓰는 DB는 `check_project.sh`가 띄우는 이 PC의 프로젝트 전용 MariaDB(포트 13314, `.env`의 `DB_NAME`)다. 1차 R4는 팀 DB 적용을 "사전 점검 후 소유자 확인"으로 미뤄 두었다.
- **Decision**: 2차 마이그레이션은 `.env`가 가리키는 DB에 적용하는 1차 방식(`npm run migrate`)을 그대로 쓴다. 대상은 다음과 같이 둔다.
  - **현재 운영 중인 DB**: 2차 배포의 기본 대상이다. 기존 데이터를 보존한다(data-model.md "데이터 보존 절차").
  - **팀 DB `ABC9pioneer14`**: 소유자가 "배포 DB를 팀 DB로 옮긴다"고 확인하면 1차 R4의 사전 점검(버전, 트리거 권한, 기존 테이블 유무)을 먼저 돌린다. 이어서 001~013을 순서대로 적용하고, 현재 DB 데이터 이전은 별도 절차로 한다. 확인 전에는 팀 DB에 쓰지 않는다.
- **Rationale**: 운영 중인 서비스의 DB를 사용자 확인 없이 바꾸면 데이터가 갈라진다. 접속 정보는 `.env`에만 두고 계획 문서에 쓰지 않는다.

## P2-R16. 시드 스크립트의 응답 모드 지정 (구현 중 결정, 2026-11-30)

- **현황**: 1차 시드(`backend/seeds/index.ts`)는 신입사원 실습에 응답 모드(불일치·장애)를 지정해 G5·G7·전문가 큐 사례를 만든다. 2차 FR-212로 서버가 신입사원의 지정을 버리면 시드가 그 사례를 만들 수 없다.
- **Decision**: 시드 프로세스만 `SEED_ALLOW_LLM_MODE=1`을 켜서 지정을 허용한다. 시드는 앱을 같은 프로세스 안에서(supertest) 부르므로 이 값은 서버 프로세스(pm2)에 전달되지 않는다. `.env`·`check_project.sh`에는 넣지 않는다.
- **Rationale**: 시험 데이터를 만드는 경로와 운영 요청 경로를 분리하면서 1차 시드 데이터(55개 테이블 행 수)를 그대로 재현할 수 있다.
