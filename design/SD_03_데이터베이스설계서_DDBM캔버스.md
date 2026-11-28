# SD_03 데이터베이스 설계서 — DDBM 캔버스 (디지털 사수 온보딩 시뮬레이터)

| 항목 | 값 |
|---|---|
| 입력 | `SD_02_UIUX설계서_DDBM캔버스.md` (화면 8 · 컴포넌트 C1~C6) · `SD_01_프로세스설계서_DDBM캔버스.md` (IPO · 게이트 G0~G9 · 인계 H1~H5) · `UC_00`~`UC_06` 전건 · 원천 DDBM 캔버스 |
| 대상 시스템명 | 디지털 사수 온보딩 시뮬레이터 [추론] — 정식 명칭 `자료 없음 — 확인 필요` (UC_00 §8 미해결 1) |
| 규모 | 영역 7 (A~G) · 테이블 43 · 뷰 14 · 트리거 12 · 유도 속성 27 (그중 유도인데 저장 6) · 도면 10 |
| DDL | 별도 파일 `ddbm_ddl.sql` — MariaDB 12.0.2에서 무오류 실행 · 재실행(멱등, 데이터 적재 뒤 재실행 포함) · 위반 거부 35건 + 대조군 통과 2건 확인 (§15-5) |
| 렌더 | 지시에 따라 렌더 링크를 싣지 않는다. 도면 10개 모두 렌더 서버 컴파일로 HTTP 200 · image/svg+xml · Syntax Error 없음 확인. 최종 렌더는 플랫폼이 한다 |

표기 규약: 원천·UC·SD_01·SD_02에서 직접 확인되는 사실은 그대로 적고, 이 문서가 보탠 설계 판단에는 `[추론]` 을 붙인다. 상류에서 이미 `[추론]` 이던 항목은 그 표시를 유지한다. 근거 열의 원천 블록은 `Intent [라벨]` 로 적는다.

---

## §1 설계 원칙

| # | 원칙 | 근거 | 스키마로의 귀결 |
|:--:|---|---|---|
| D1 | **화면에 뜨는 값만 저장한다** — 모든 컬럼은 SD_02 표시 항목 · SD_01 IPO Output · UC 사후조건 중 하나로 역추적된다 | 생성 규약 근거 규율 1 | §2-1 전수표 → §2-2 판정표 → 컬럼. 근거 없는 컬럼 0건 |
| D2 | **상태는 가능한 한 유도한다** — 탑재·게시·채점·발급 상태(C5)는 저장하지 않고 뷰 한 곳에서 계산한다 | SD_02 U7 · SD_01 §7-3 "같은 신입사원의 KPI가 조회 시점마다 달라진다" | 저장 상태 컬럼은 `scenario_version.status`(초안/게시) 1개뿐. 나머지는 §2-3 뷰 |
| D3 | **원본 민감 값은 저장 구조에 자리가 없다** — 원본 열·'원본 유지' 처리 값을 두지 않는다 | BR-OB-05 · SD_01 §3-3 "상태값 자체를 두지 않는 편이 안전" · SD_02 U6 · Intent [핵심 이네이블러] 3 | `masked_value` 에 변환 값만 · 처리 방식 CHECK 에 `mask`·`synthetic` 둘뿐 |
| D4 | **게시된 판은 바꾸지 않는다** — 갱신은 새 판이고 하류는 판을 고정 참조한다 | SD_01 §8 버전 참조 사슬 [추론] · BR-OB-09 · Intent [비용] 3 | 게시 판 수정·삭제 거부 트리거 · `practice_run.version_id` · `curriculum_item.version_id` |
| D5 | **게이트 판정은 한 곳에서만** — 막힘 여부는 `v_gate_judgment` 하나가 답하고, `gate_event` 는 그 결과의 발생·해제 이력만 남긴다 | SD_01 §9 · SD_02 §11 사상 규칙 1 | 게이트 = 1급 엔티티(`gate_def`·`gate_event`·`work_request`) |
| D6 | **CHECK 로 못 거는 규칙은 어디서 강제되는지 적는다** | 생성 규약 절차 9 | §15-4 BR 대응표의 `강제 위치` 열 — 트리거 / 애플리케이션 / 미강제(사유) |
| D7 | **없는 상수는 비워 둔다** — 보존기간·LLM 허용 응답시간·수료 기준·KPI 정의 | SD_01 §1-2 원칙 5 · UC_00 §8 | `completion_judgment.criteria_ref` 는 NULL 허용 컬럼으로만 두고 §18에 남긴다 |

### 1-1 명명·타입 규약

| 항목 | 규약 |
|---|---|
| 테이블·컬럼 | 영어 snake_case 단수형. 화면 라벨(한글)은 애플리케이션 사전에서 매핑 [추론] |
| 기본키 | `<엔티티>_id BIGINT`. 표준은 `GENERATED ALWAYS AS IDENTITY` 이나 MariaDB 미지원으로 `AUTO_INCREMENT` 사용 (DDL 이탈 기록 1) |
| 코드값 | `VARCHAR` + `CHECK (... IN (...))`. 별도 코드 테이블은 게이트 정의(`gate_def`)만 둔다 — 표준 문구를 이력과 함께 조회해야 하기 때문 |
| 긴 본문 | `VARCHAR(4000)` / 조문 원문 `VARCHAR(8000)`. 표준 `CLOB` 은 MariaDB 미지원 |
| 시각 | `TIMESTAMP`, 기본값 `CURRENT_TIMESTAMP` |
| 상태 코드 ↔ 화면 배지 | `blocked_g0`→점검 차단 · `held_g1`→탑재 보류 · `publish_blocked_g2`→게시 차단 · `superseded`→이전 판 · `ungraded_g6`→미채점 · `narrative_withheld_g7`→서술 평가 보류 · `appeal_pending`→이의 검토 대기 · `unmet_g8`→미충족 · `failed_g9`→발급 실패 - 재시도 대상 |

---

## §2 표출 항목과 유도 속성

### 2-1 화면 표출 항목 전수

성격: **저장** = 사람이 정하거나 외부에서 들어온 값 · **유도** = 다른 저장 값으로 계산 · **상수** = 기준 데이터나 고정 문구. `D-nn` 은 §2-3 유도 속성 번호.

| ID | 화면 | 영역 | 표시 항목 | 성격 | 근거(IPO·UC) |
|:--:|---|---|---|:--:|---|
| I01 | 공통 | C1 진행 레일 | 단계 상태(완료·현재·차단 G#·예정) | 유도 D-01 | SD_02 §2-3 · UC1~UC6 기본흐름 |
| I02 | 공통 | C2 차단 블록 | 게이트 ID·이름·사유 표준 문구 | 상수 | SD_01 §9 · SD_02 §11 표준 문구 |
| I03 | 공통 | C2 차단 블록 | 해제 주체·다음 행동 버튼 라벨 | 상수 | SD_02 §3-3 변형 A~D |
| I04 | 공통 | C2 차단 블록 | 표시 여부(게이트 발동 중인가) | 유도 D-02 | SD_02 U1 |
| I05 | 공통 | C2 B형 | 요청 발송됨 - 수신 역할 | 저장 | SD_02 §3-3 B형 · U2 |
| I06 | 공통 | C2 B형 | 요청 처리됨(블록 해제) | 유도 D-22 | SD_02 §3-3 "해제 조건이 충족돼야만 사라진다" |
| I07 | 공통 | C4 비활성 버튼 | 활성/비활성 + 사유 문구 | 유도 D-02 | SD_02 §11 사상 규칙 1·2 |
| I08 | 공통 | C3 조문 칩 | 조문 라벨 · 연결됨/미연결 | 저장 · 유도 D-09 | 1.4 Output · 3.5 · 3.12 |
| I09 | 공통 | C3 드로어 | 조문 원문 · 출처 | 저장 | Intent [핵심 데이터] 1 · SD_02 §3-4 |
| I10 | 공통 | C3 드로어 | 연결 단계 · 판 | 저장 | SD_02 §3-4 · SD_01 §8 |
| I11 | 공통 | C6 마스킹 값 셀 | 변환 값 · '합성' 표식 | 저장 | UC2 기본흐름 2 · BR-OB-05 |
| I12 | S0 | 로그인 | 계정(마스킹 `***@***.kr`) | 유도 D-15 | 3.1 Input · BR-OB-08 |
| I13 | S0 | G3 블록 | SSO 인증 결과(실패) | 저장 | 3.1 Output · UC3 E1 |
| I14 | S0 | 작업 목록 | 구분 · 항목 · 상태(진입 불가 등), 역할별 | 유도 D-16 | SD_02 §4-2 · H2 · H3 · 1.5 · 0.1 |
| I15 | S1 | 머리줄 | 반입 건 번호 `DS-0007` | 저장 | 0.1 · SD_02 §5-1 |
| I16 | S1 | 반입 방식 | 원천 반입 / 전량 합성 | 저장 | 0.1 · 0.1A · UC2 A1 |
| I17 | S1 | 반입 방식 | 원천 종류(업무 처리 이력·에러 로그·FAQ 로그) | 저장 | 0.1 Input · Intent [핵심 데이터] 2 |
| I18 | S1 | 민감 항목 표시본 | 항목 | 저장 | 0.1 Output |
| I19 | S1 | 민감 항목 표시본 | 변환 값(항목당 대표 1건) | 유도 D-05 | 0.2 Output · SD_02 §5-2 |
| I20 | S1 | 민감 항목 표시본 | 민감 구분(개인정보·실거래가 등) | 저장 | 0.1 Output · UC2 기본흐름 1 |
| I21 | S1 | 민감 항목 표시본 | 처리 방식(마스킹/합성) | 저장 | 0.2 Input · UC2 기본흐름 2 |
| I22 | S1 | 점검 결과 | 대상 · 결과(통과/잔존 검출) | 저장 | 0.3 Output · UC2 E1 |
| I23 | S1 | G1 블록 | 보안성 검토 결과 | 저장 | 0.4 Input · UC2 E2 |
| I24 | S1 | 하단 | 탑재 상태 배지 | 유도 D-04 | SD_02 §3-5 · UC2 2~4 |
| I25 | S2 | 머리줄 | 시나리오 코드 `급여-01` | 저장 | 1.1 · SD_02 §6-1 |
| I26 | S2 | 머리줄 | 판 `v2` | 저장 | 1.1 A1 · BR-OB-09 |
| I27 | S2·S3 | 머리줄·목록 | 게시 상태 배지(초안·게시 차단·게시·이전 판) | 유도 D-06 | SD_02 §3-5 · §7-1 · UC1 5~6 · E2 |
| I28 | S2 | 선정 핵심 업무 | 직무 | 저장 | 1.1 Input · Intent [핵심 활동] 1 |
| I29 | S2 | 선정 핵심 업무 | 후보 업무 · 선정 체크 | 저장 | 1.2 Input/Output |
| I30 | S2 | 선정 핵심 업무 | 선정 건수 · 5건 초과 경고 | 유도 D-07 | 1.2 · UC1 E1 · BR-OB-01 |
| I31 | S2 | 시나리오 트리 | 단계 번호 · 업무 | 저장 | 1.3 Output |
| I32 | S2 | 시나리오 트리 | 선택지 분기 `n갈래` | 유도 D-08 | 1.3 Output |
| I33 | S2 | 시나리오 트리 | 모범 답안 등록/미등록 · Rubric 등록/미등록 | 유도 D-09 | 1.5 Output · SD_02 §6-2 |
| I34 | S2 | 시나리오 트리 | 트리 구조 검증 결과(끊긴 분기) | 유도 D-09 | 1.3 Process [추론] · UC1 기본흐름 3 |
| I35 | S2 | 예외 케이스 | 예외 케이스 내용 | 저장 | 1.5 · UC1 기본흐름 5 |
| I36 | S2 | G2 블록 | 미연결 단계 목록 `(2, 3)` | 유도 D-09 (발생 시점 사본 D-20) | 1.6 Output · UC1 E2 |
| I37 | S3 | 머리줄 | 과정명 | 저장 | 2.1 Output |
| I38 | S3 | 게시 시나리오 목록 | 직무 · 시나리오명 · 판 · 선택 | 저장 | 2.1 Input H2 |
| I39 | S3 | 세션·배정 | 세션명 | 저장 | 2.2 Input |
| I40 | S3·S5-B·S6 | 신입사원 | 이름(마스킹 `김**`) | 유도 D-15 | 2.2 Input · SD_02 §1 표기 규약 |
| I41 | S3 | 세션·배정 | 신입사원 직무 · 배정 체크 | 저장 | 2.2 Output H3 |
| I42 | S3 | 무효 차단 블록 | 비게시 판 포함 사유(구판→신판) | 유도 D-11 | SD_01 §8 H3 무효 조건 [추론] |
| I43 | S4 | 머리줄 | 직무 · 시나리오명 · 미션 번호 · 판 고정 | 저장 | 3.2 Output · SD_01 §8 |
| I44 | S4 | 클론 화면 | 탑재 데이터 값(대상자 `김**`) | 저장 | 3.3 Input H1 · C6 |
| I45 | S4 | 클론 화면 | 입력값·문서(입사일·근무 일수) | 저장 | 3.3 Input · UC3 기본흐름 3 |
| I46 | S4 | 인라인 오류 | 실제 프로그램 오류 메시지 원문 | 상수(카탈로그) | 3.3 Output · BR-OB-04 · Intent [핵심 데이터] 2 |
| I47 | S4 | 분기 선택 | 선택지 라벨 · 선택 결과 | 저장 | 3.4 Output |
| I48 | S4 | 디지털 사수 패널 | 피드백 대상 단계 번호 | 저장 | 3.5 |
| I49 | S4 | 디지털 사수 패널 | 교정 가이드 · 다음 행동 지침(표시분) | 저장 + 표시 여부 유도 D-12 | 3.8 Output · UC4 기본흐름 4 |
| I50 | S4 | 디지털 사수 패널 | 근거 조문(LLM 인용) | 저장 | 3.7 Input · BR-OB-03 |
| I51 | S4 | 디지털 사수 패널 | 정답 처리(교정 없이 조문·지침만) | 유도인데 저장 D-14 | UC4 A1 |
| I52 | S4 | G5 블록·지연 안내 | 응답 판정(일치·불일치·지연·대기) · 대체 조문 원문 | 유도 D-12 | 3.6 E1 · 3.7 · UC4 E1 · E2 |
| I53 | S4 | 추가 질문 | 질문 문장 · 대화 회차 | 저장 | 3.8 A2 · UC4 A2 |
| I54 | S4 | 전역 오류 띠 | 오류 기록 번호 · 보존된 직전 단계 | 저장 | 3.3 E3 · UC3 E3 · SD_02 §12 |
| I55 | S5-A·S5-B·S6 | 채점 상태 배지 | 정상·미채점·서술 평가 보류·이의 검토 대기 | 유도 D-10 | H4 · UC5 E1 · E2 · A1 |
| I56 | S5-A | 채점 결과 표 | 단계 · 유형(분기/입력 폼/서술) | 저장 | 3.10 · BR-OB-02 |
| I57 | S5-A | 채점 결과 표 | 점수(분자) · 감점 사유 | 유도인데 저장 D-26 | 3.10 · 3.11 · UC5 기본흐름 4 |
| I58 | S5-A | 채점 결과 표 | 배점(분모) | 저장 | 1.5 Rubric · BR-OB-06 |
| I59 | S5-A | 채점 결과 표 | 근거 조문 · 평가 보류 표시 | 저장 | 3.12 · UC5 E2 |
| I60 | S5-A | 확인·종료 | 이의 신고(판정 오류 신고) | 저장 | 3.12 A1 · UC5 A1 |
| I61 | S5-A | 확인·종료 | 결과 확인 완료 · 종료/재실습 버튼 활성 | 저장 · 유도 D-24 | 3.13 · 3.14 · UC5 기본흐름 5 |
| I62 | S5-A | 확인·종료 | 실습 종료 / 재실습 선택 | 저장 | 3.14 · UC3 A1 · BR-OB-07 |
| I63 | S5-B | 예외 목록 | 신입사원 · 시나리오 판 · 미션 · 상태 | 저장 + 유도 D-10 | 3.9 G6 · 3.12 · UC5 E1 |
| I64 | S5-B | 비활성 버튼 | 재채점 실행 · 이의 처리 | 상수(영구 비활성) | SD_02 §9-3 · §18-2·3 |
| I65 | S6 | KPI 표 | 과정명 | 저장 | 4.1 |
| I66 | S6 | KPI 표 | 이수 시나리오 `○ / ○` | 유도 D-17 | 4.1 · UC6 기본흐름 3 |
| I67 | S6 | KPI 표 | 채점 상태 분해(정상 n · 서술 평가 보류 n …) | 유도 D-18 | 4.1 · SD_01 §7-3 |
| I68 | S6 | KPI 표 | 수료 판정(미판정·충족·미충족) | 유도 D-19 (판정 결과는 D-27) | 4.2 · UC6 기본흐름 4 |
| I69 | S6 | KPI 표 | 발급 상태(미판정·미충족·발급 완료·발급 실패) | 유도 D-13 | 4.3 · UC6 E2 |
| I70 | S6 | 수료 기준 표시 | 적용 수료 기준 | 저장(NULL — 기준 미확정) + 상수 문구 | 4.2 Input · UC6 비고 |
| I71 | S6 | G8 블록 | 미충족 항목 | 저장 | 4.2 Output · UC6 E1 |
| I72 | S6 | G9 블록 | 발급 시도 결과 · 실패 내용 | 저장 | 4.3 Output · UC6 E2 |

전수 72항목: 저장 44 · 유도 22 · 유도인데 저장 2 · 상수 4 (한 행에 두 성격이 섞인 항목은 앞에 적은 주 성격으로 셌다). 유도 번호 D-nn 은 항목이 아니라 산출식 단위라 수가 다르다.

### 2-2 저장/유도 판정

| ID | 판정 | 저장 위치 (테이블.컬럼) 또는 유도 번호 | 판정 이유 |
|:--:|:--:|---|---|
| I02·I03 | 상수 | `gate_def.gate_name` · `standard_message` · `release_type` | SD_02 §11 표준 문구 원문을 기준 데이터로 적재. 해제 주체 라벨은 `release_type` 으로 애플리케이션이 고른다 [추론] |
| I05 | 저장 | `work_request` 행 | 사람이 요청 버튼을 누른 사실 |
| I08~I10 | 저장 | `sop_clause.clause_code` · `body` · `sop_document.title` · `step_clause_link` · `scenario_version.version_no` | SOP 데이터셋(외부 유입)과 전문가 연결 결정 |
| I11·I44 | 저장 | `masked_value.transformed_value` · `applied_treatment` (노출은 `v_loaded_value`) | 변환 엔진 산출물이자 탑재 대상 |
| I13 | 저장 | `auth_attempt.result` | SSO 회신(외부) |
| I15~I18·I20·I21 | 저장 | `intake_batch.batch_code` · `intake_mode` · `intake_source.source_kind` · `intake_field.field_name` · `sensitivity_kind` · `treatment` | IT 담당자 선택·반입 사실 |
| I22·I23 | 저장 | `residual_check.result` · `infosec_review.result` | 점검 엔진·조직 절차의 판정 결과(외부) |
| I25·I26·I28·I29·I31 | 저장 | `scenario.code` · `scenario_version.version_no` · `scenario.job_family` · `task_candidate.task_name` · `version_task` · `scenario_step.step_no` · `version_task_id` | 전문가 저작 |
| I35 | 저장 | `exception_case.description` | 전문가 저작 |
| I37~I39·I41 | 저장 | `curriculum.name` · `curriculum_item` · `training_session.name` · `app_user.job_family` · `session_assignment` | HR 편성 결정 |
| I43 | 저장 | `scenario.job_family` · `scenario.title` · `scenario_mission.mission_no` · `practice_run.version_id` | 판 고정 참조 |
| I45 | 저장 | `step_input_value.input_value` | 신입사원 입력 |
| I46 | 상수 | `clone_error_message.message_text` (조회: `validation_error.error_code` 조인) | 실제 프로그램 원문 카탈로그. 데이터 자체는 §18-11 |
| I47·I48 | 저장 | `step_choice.label` · `step_attempt.choice_id` · `step_attempt.step_id` | 신입사원 선택 |
| I49·I50·I53 | 저장 | `feedback_turn.guide_text` · `next_action_text` · `question_text` · `turn_no` · `feedback_citation` | LLM 회신(외부)·신입사원 질문. 표시 여부만 D-12 |
| I54 | 저장 | `sandbox_error.error_ref_no` · `last_attempt_id` | 장애 기록 |
| I56·I58·I59 | 저장 | `scenario_step.step_type` · `rubric_max_score` · `grading_line.basis_clause_id` · `line_status` | 저작 결정·채점 기록 |
| I60~I62 | 저장 | `appeal` · `mission_grading.confirmed_at` · `practice_run.ended_at` · `end_kind` · `retry_of` | 신입사원 행위 |
| I70~I72 | 저장 | `completion_judgment.criteria_ref`(NULL) · `judgment_unmet_item.item_text` · `certificate_issue.result` · `failure_detail` · `external_ref` | 판정 기록·외부 회신 |
| 나머지 | 유도 | §2-3 D-01~D-27 | 다른 저장 값으로 계산 가능 |

### 2-3 유도 속성 총괄표

구현 위치는 `뷰` · `생성 컬럼` · `애플리케이션` 중 하나다. 같은 값을 두 곳에서 계산하지 않는다 — 애플리케이션은 뷰 결과를 받아 표시 형식만 바꾼다.

| 번호 | 유도 속성 | 산출식 | 입력 컬럼 | 산출 시점 | 구현 위치 | 저장 여부와 근거 |
|:--:|---|---|---|---|---|---|
| D-01 | 진행 레일 단계 상태 | 역할별 레일에서 현재 IPO 단계 위치 + 해당 단계에 D-02 차단 있으면 `차단(G#)` | 화면 진행 위치, `v_gate_judgment` | 화면 렌더 | 애플리케이션 | 저장 안 함 — 차단 여부는 D-02만 쓴다 |
| D-02 | 게이트 차단 여부 (C2 표시 · C4 비활성) | G0~G9 판정식 합집합(§13) | 게이트별 입력 테이블 | 조회 시 | 뷰 `v_gate_judgment` | 저장 안 함 — 단일 판정 지점 |
| D-03 | 변환 시점 처리 방식 | 변환 실행 당시 `intake_field.treatment` | `intake_field.treatment` | 변환 실행 | — | **유도인데 저장** `masked_value.applied_treatment` — G0 뒤 처리 방식을 재선택하면 원천 값이 바뀌므로 당시 값을 고정. 재계산 금지 |
| D-04 | 탑재 상태 (C5) | 탑재됨 → `loaded` · 최근 보안성 검토 실패 → `held_g1` · 최근 회차 잔존 → `blocked_g0` · 최근 회차 전건 통과 → `awaiting_approval` · 그 외 `transforming` | `loaded_dataset` · `infosec_review` · `transform_run` · `residual_check` | 조회 시 | 뷰 `v_intake_status` | 저장 안 함 |
| D-05 | S1 대표 변환 값 | 최근 회차에서 `record_no` 최소 행의 `transformed_value` | `masked_value` · `transform_run.run_no` | 조회 시 | 애플리케이션 | 저장 안 함 |
| D-06 | 판 표시 상태 | 게시이며 현재 판 → `published` · 게시이나 더 높은 게시 판 있음 → `superseded` · 초안이며 미연결 단계 있음 → `publish_blocked_g2` · 그 외 `draft` | `scenario_version.status` · `version_no` · `step_clause_link` | 조회 시 | 뷰 `v_version_display` (현재 판 판정은 `v_current_version`) | 저장 안 함 — '이전 판'을 저장하면 새 판 게시 때마다 갱신 규칙이 필요해진다 |
| D-07 | 선정 건수 · 초과 경고 | `COUNT(version_task)` / 경고 = 건수 > 5 | `version_task` | 조회 시 | 뷰 `v_version_display.selected_task_count` (경고 비교만 애플리케이션) | 저장 안 함 |
| D-08 | 선택지 분기 수 | `COUNT(step_choice)` per step | `step_choice` | 조회 시 | 뷰 `v_step_authoring.branch_count` | 저장 안 함 |
| D-09 | 단계 저작 완비 표시 | 조문 연결 수 · 모범 답안 IS NOT NULL · Rubric IS NOT NULL · 다음 단계 없는 비종단 선택지 수 | `step_clause_link` · `scenario_step` · `step_choice` | 조회 시 | 뷰 `v_step_authoring` | 저장 안 함 |
| D-10 | 채점 상태 (C5) | 이의 있음 → `appeal_pending`(표시) · 미션 Rubric 미완비 → `ungraded_g6` · 채점 행 없음 → `grading` · 보류 행 있음 → `narrative_withheld_g7` · 그 외 `normal` | `mission_grading` · `grading_line` · `appeal` · `v_mission_rubric` | 조회 시 | 뷰 `v_grading_status` | 저장 안 함 — H4 필수 항목이지만 계산으로 충분 |
| D-11 | 커리큘럼 판 유효성 | 항목 판의 D-06 = `published` 이면 유효 | `curriculum_item` · D-06 | 조회 시 | 뷰 `v_curriculum_validity` | 저장 안 함 |
| D-12 | 피드백 응답 판정 · 표시 본문 | 시간 초과 → `timeout` · 무응답 → `waiting` · 인용 0건 또는 연결 밖 인용 → `mismatch` · 그 외 `matched`. `matched` 일 때만 가이드·지침 노출 | `feedback_turn` · `feedback_citation` · `step_clause_link` | 조회 시 | 뷰 `v_feedback_display` | 저장 안 함 — G5 단일 판정 지점 |
| D-13 | 발급 상태 (C5) | 판정 없음 → `not_judged` · 최신 판정 미충족 → `unmet_g8` · 발급 성공 있음 → `issued` · 시도만 있음 → `failed_g9` · 그 외 `met_not_issued` | `v_latest_judgment` · `certificate_issue` | 조회 시 | 뷰 `v_assignment_kpi.issue_status` | 저장 안 함 |
| D-14 | 정답 처리 여부 | 제출이 모범 답안과 일치 | `step_attempt` · `step_input_value` · `scenario_step.model_answer` | 피드백 생성 시 | — | **유도인데 저장** `feedback_turn.is_correct` — 입력 폼·문서 비교가 엔진 판단을 포함하고, 신입사원에게 "정답"으로 보여 준 사실의 증빙이다. 재계산 금지 |
| D-15 | 마스킹 이름·계정 | 이름 첫 글자 + `**` / `***@***.` + 최상위 도메인 | `app_user.display_name` · `sso_login_id` | 조회 시 | 뷰 `v_user_public` | 저장 안 함 — 원값은 이 뷰 밖으로 나가지 않는다(§16) |
| D-16 | 작업 목록 | 역할별 합성: 신입=배정 커리큘럼 판, 전문가=초안 판·`rubric_register` 요청, HR=과정·KPI 행, IT=`v_intake_status` 미완료 건, 관리자=D-10 예외 건 | 각 뷰 · `work_request` | 조회 시 | 애플리케이션 (뷰 조합) | 저장 안 함. 범위(배정분/게시 전체)는 §18-9 |
| D-17 | 이수 시나리오 | 분자: 배정에 연결된 종료 실습의 서로 다른 판 중 커리큘럼 포함분 / 분모: 커리큘럼 항목 수 | `practice_run` · `curriculum_item` | 조회 시 | 뷰 `v_assignment_kpi` | 저장 안 함. **잠정 산식 [추론]** — KPI 정의 `자료 없음`(§18-5) |
| D-18 | 채점 상태 분해 | 배정 실습들의 D-10 상태별 건수 | `v_grading_status` · `practice_run` | 조회 시 | 뷰 `v_assignment_kpi` | 저장 안 함 |
| D-19 | 최신 수료 판정 | 배정별 `judged_at` 최댓값 행 | `completion_judgment` | 조회 시 | 뷰 `v_latest_judgment` | 저장 안 함 — 재판정 이력은 행으로 쌓는다 |
| D-20 | 게이트 발생 사유 상세 | 발생 시점 D-09 결과 등(예: 미연결 단계 `2, 3`) | D-02 입력 | 게이트 발생 | — | **유도인데 저장** `gate_event.detail` — 해제 뒤에는 원천이 바뀌어 당시 사유를 재계산할 수 없다(감사) |
| D-21 | 판 라벨 `v2` | `'v' ‖ version_no` | `scenario_version.version_no` | 렌더 | 애플리케이션 | 저장 안 함 |
| D-22 | 요청 처리 여부 | 연결 `gate_event.cleared_at IS NOT NULL` | `gate_event` | 조회 시 | 애플리케이션 (조인) | 저장 안 함 — 요청 상태 컬럼을 따로 두면 게이트 해제와 어긋난다 |
| D-23 | 열린 게이트 표지 | `CASE WHEN cleared_at IS NULL THEN 1 END` | `gate_event.cleared_at` | 행 변경 시 | **생성 컬럼** `gate_event.open_flag` (STORED) | 저장(생성) — `UNIQUE` 로 "같은 대상에 열린 게이트 1건"을 강제하는 데 필요 |
| D-24 | 종료·재실습 버튼 활성 | `confirmed_at IS NOT NULL` 또는 D-10 = `ungraded_g6` | `mission_grading` · D-10 | 렌더 | 애플리케이션 | 저장 안 함 (SD_02 §9-1·§9-3 [추론]) |
| D-25 | 미션 Rubric 완비 | 미션의 모든 단계가 `rubric_criteria IS NOT NULL` | `scenario_step` | 조회 시 | 뷰 `v_mission_rubric` | 저장 안 함 — G6 입력 |
| D-26 | 단계 점수 · 감점 사유 | Rubric·모범 답안 대비 규칙 채점 / 서술은 LLM 보조 평가 | `step_attempt` · `scenario_step` · LLM 회신 | 채점 시 | — | **유도인데 저장** `grading_line.score` · `deduction_reason` — 수료 판정·이의 제기의 대상이 되는 증빙. LLM 평가는 재현되지 않는다. 재계산 금지(재채점 트리거는 §18-3) |
| D-27 | 수료 판정 결과 | 수료 기준 대비 충족 여부 | D-17 · D-18 · 기준(미확정) | 판정 요청 시 | — | **유도인데 저장** `completion_judgment.result` — 기준이 바뀌어도 당시 판정을 고정(H5 증빙). 재판정은 새 행 |

---

## §3 영역 구분과 개념 모델

영역 경계는 **쓰기 주체와 생애주기**로 갈랐다.

| 영역 | 이름 | 쓰기 주체 | 생애주기 | 프로세스·화면 | 인계물 |
|:--:|---|---|---|---|---|
| A | 학습 데이터 비식별 탑재 | IT / 전산 시스템 관리 부서 [추론], 마스킹·합성 엔진 | 반입 → 변환(회차 반복) → 점검 → 탑재 후 고정 | P0 · S1 | H1 |
| B | 시나리오·채점기준 저작 | 현업 부서장 및 실무 전문가 | 초안 → 게시 후 불변, 갱신은 새 판 | P1 · S2 | H2 |
| C | 과정 편성·배정 | 인사팀(HR) 및 교육 담당자 | 편성 → 배정, 판 교체 가능 | P2 · S3 | H3 |
| D | 모의 실습·피드백 | 신입사원, 피드백 엔진 | 실습마다 새로 생기고 누적(무제한 반복) | P3a · S4 | H4 일부 |
| E | 채점·이의 | 채점 서비스, 신입사원 | 최종 제출 시 생성, 확인 후 고정 | P3b · S5 | H4 |
| F | 성과·수료 | HR, 수료증 발급 시스템 | 판정·발급 시도가 이력으로 누적 | P4 · S6 | H5 |
| G | 공통 추적 | 전 역할·SSO·전 엔진 | 사용자는 장기, 인증·게이트·요청은 사건 단위 누적 | 전 화면 · C2 | — |

@startuml
skinparam backgroundColor #F3F1EB
skinparam shadowing false
title 개념 모델 - 영역과 인계
rectangle "A 학습 데이터 비식별 탑재\n반입 건 - 변환 회차 - 탑재 데이터셋" as A
rectangle "B 시나리오 채점기준 저작\n시나리오 - 판 - 미션 - 단계 - 조문" as B
rectangle "C 과정 편성 배정\n커리큘럼 - 세션 - 배정" as C
rectangle "D 모의 실습 피드백\n실습 - 단계 제출 - 피드백" as D
rectangle "E 채점 이의\n미션 채점 - 채점 행 - 이의" as E
rectangle "F 성과 수료\n수료 판정 - 발급 시도" as F
rectangle "G 공통 추적\n사용자 - 인증 - 게이트 이벤트 - 요청" as G
A --> D : H1 탑재 데이터셋 고정 참조
B --> C : H2 게시 판
B --> D : H2 판 고정 참조
C --> D : H3 배정
D --> E : 최종 제출
E --> F : H4 채점 결과
C --> F : 배정 단위 판정
G ..> A : 게이트 G0 G1
G ..> B : 게이트 G2
G ..> D : 게이트 G3 G4 G5
G ..> E : 게이트 G6 G7
G ..> F : 게이트 G8 G9
@enduml

---

## §4 전체 ERD

테이블 43개라 컬럼을 PK로만 줄였다. 상세 컬럼은 §5~§11 영역 도면에 있다. 사용자(`app_user`)로 가는 작성자·처리자 FK는 선이 너무 많아져 생략했다 — 영역 도면에 표시한다.

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 전체 ERD - 디지털 사수 온보딩 시뮬레이터
package "A 비식별 탑재" {
  entity "intake_batch" as ib {
    * batch_id <<PK>>
  }
  entity "intake_source" as isrc {
    * source_id <<PK>>
  }
  entity "intake_field" as ifd {
    * field_id <<PK>>
  }
  entity "transform_run" as tr {
    * run_id <<PK>>
  }
  entity "masked_value" as mv {
    * value_id <<PK>>
  }
  entity "residual_check" as rc {
    * check_id <<PK>>
  }
  entity "infosec_review" as ir {
    * review_id <<PK>>
  }
  entity "loaded_dataset" as ld {
    * dataset_id <<PK>>
  }
}
package "B 시나리오 저작" {
  entity "sop_document" as sd {
    * doc_id <<PK>>
  }
  entity "sop_clause" as cl {
    * clause_id <<PK>>
  }
  entity "scenario" as sc {
    * scenario_id <<PK>>
  }
  entity "scenario_version" as sv {
    * version_id <<PK>>
  }
  entity "task_candidate" as tc {
    * candidate_id <<PK>>
  }
  entity "version_task" as vt {
    * version_task_id <<PK>>
  }
  entity "scenario_mission" as sm {
    * mission_id <<PK>>
  }
  entity "scenario_step" as st {
    * step_id <<PK>>
  }
  entity "step_choice" as ch {
    * choice_id <<PK>>
  }
  entity "step_clause_link" as lk {
    * step_id <<PK>>
    * clause_id <<PK>>
  }
  entity "exception_case" as ec {
    * case_id <<PK>>
  }
}
package "C 편성 배정" {
  entity "curriculum" as cu {
    * curriculum_id <<PK>>
  }
  entity "curriculum_item" as ci {
    * curriculum_id <<PK>>
    * version_id <<PK>>
  }
  entity "training_session" as ts {
    * training_session_id <<PK>>
  }
  entity "session_assignment" as sa {
    * assignment_id <<PK>>
  }
}
package "D 실습 피드백" {
  entity "practice_run" as pr {
    * run_id <<PK>>
  }
  entity "step_attempt" as sat {
    * attempt_id <<PK>>
  }
  entity "step_input_value" as siv {
    * attempt_id <<PK>>
    * field_key <<PK>>
  }
  entity "validation_error" as ve {
    * attempt_id <<PK>>
  }
  entity "clone_error_message" as cem {
    * error_code <<PK>>
  }
  entity "feedback_turn" as ft {
    * turn_id <<PK>>
  }
  entity "feedback_citation" as fc {
    * turn_id <<PK>>
    * clause_id <<PK>>
  }
  entity "sandbox_error" as se {
    * error_id <<PK>>
  }
}
package "E 채점 이의" {
  entity "mission_grading" as mg {
    * grading_id <<PK>>
  }
  entity "grading_line" as gl {
    * line_id <<PK>>
  }
  entity "appeal" as ap {
    * appeal_id <<PK>>
  }
}
package "F 성과 수료" {
  entity "completion_judgment" as cj {
    * judgment_id <<PK>>
  }
  entity "judgment_unmet_item" as ju {
    * judgment_id <<PK>>
    * item_no <<PK>>
  }
  entity "certificate_issue" as cis {
    * issue_id <<PK>>
  }
}
package "G 공통 추적" {
  entity "app_user" as u {
    * user_id <<PK>>
  }
  entity "user_role" as ur {
    * user_id <<PK>>
    * role <<PK>>
  }
  entity "auth_attempt" as aa {
    * auth_id <<PK>>
  }
  entity "gate_def" as gd {
    * gate_code <<PK>>
  }
  entity "gate_event" as ge {
    * event_id <<PK>>
  }
  entity "work_request" as wr {
    * request_id <<PK>>
  }
}
ib ||--o{ isrc
ib ||--o{ ifd
ib ||--o{ tr
tr ||--o{ mv
ifd ||--o{ mv
tr ||--o{ rc
isrc ||--o{ rc
ib ||--o{ ir
ib ||--o| ld
sd ||--o{ cl
sc ||--o{ sv
sv ||--o{ vt
tc ||--o{ vt
sv ||--o{ sm
sm ||--o{ st
vt ||--o{ st
st ||--o{ ch
st ||--o{ lk
cl ||--o{ lk
sv ||--o{ ec
cu ||--o{ ci
sv ||--o{ ci
cu ||--o{ ts
ts ||--o{ sa
sv ||--o{ pr
ld ||--o{ pr
sa |o--o{ pr
pr ||--o{ sat
st ||--o{ sat
sat ||--o{ siv
sat ||--o{ ve
cem ||--o{ ve
sat ||--o{ ft
ft ||--o{ fc
cl ||--o{ fc
pr ||--o{ se
pr ||--o{ mg
sm ||--o{ mg
mg ||--o{ gl
st ||--o{ gl
mg ||--o| ap
sa ||--o{ cj
cj ||--o{ ju
cj ||--o{ cis
u ||--o{ ur
u |o--o{ aa
gd ||--o{ ge
ge ||--o{ wr
ge }o..o| gl : subject 다형 참조
@enduml

---

## §5 A 학습 데이터 비식별 탑재

### 5-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 A ERD - 학습 데이터 비식별 탑재
entity "app_user" as u {
  * user_id <<PK>>
}
entity "intake_batch" as ib {
  * batch_id <<PK>>
  --
  * batch_code
  * intake_mode
  * requested_by <<FK>>
  * created_at
}
entity "intake_source" as isrc {
  * source_id <<PK>>
  --
  * batch_id <<FK>>
  * source_kind
}
entity "intake_field" as ifd {
  * field_id <<PK>>
  --
  * batch_id <<FK>>
  * field_name
  * sensitivity_kind
  * treatment
}
entity "transform_run" as tr {
  * run_id <<PK>>
  --
  * batch_id <<FK>>
  * run_no
  * executed_at
  * executed_by <<FK>>
}
entity "masked_value" as mv {
  * value_id <<PK>>
  --
  * run_id <<FK>>
  * field_id <<FK>>
  * record_no
  * transformed_value
  * applied_treatment <<derived>>
}
entity "residual_check" as rc {
  * check_id <<PK>>
  --
  * run_id <<FK>>
  * source_id <<FK>>
  * result
  * checked_at
}
entity "infosec_review" as ir {
  * review_id <<PK>>
  --
  * batch_id <<FK>>
  * result
  * reviewed_at
  * recorded_by <<FK>>
}
entity "loaded_dataset" as ld {
  * dataset_id <<PK>>
  --
  * batch_id <<FK>>
  * run_id <<FK>>
  * review_id <<FK>>
  * approved_by <<FK>>
  * loaded_at
}
u ||--o{ ib
ib ||--|{ isrc
ib ||--o{ ifd
ib ||--o{ tr
tr ||--o{ mv
ifd ||--o{ mv
tr ||--o{ rc
isrc ||--o{ rc
ib ||--o{ ir
ib ||--o| ld
tr ||--o| ld
ir ||--o| ld
@enduml

### 5-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| intake_batch | S1 반입 건 | `batch_code` UNIQUE · `intake_mode` | IT 담당자 | 반입 요청 시 생성, 이후 불변 |
| intake_source | 반입 원천 종류 = 점검 대상 | `source_kind` (UC2 A1이면 `synthetic`) | IT 담당자 | 반입과 함께 |
| intake_field | 민감 항목 표시본 1행 | `sensitivity_kind` · `treatment` | 마스킹 엔진(식별) · IT(처리 방식 선택) | G0 재선택 시 `treatment` 만 갱신 |
| transform_run | 변환 실행 회차 | `run_no` (G0 루프마다 +1) | 마스킹·합성 엔진 | 회차마다 추가, 불변 |
| masked_value | 변환 값(원본 없음) | `transformed_value` · `applied_treatment` | 엔진 | 회차와 함께 생성, 불변 |
| residual_check | 회차 × 원천별 잔존 점검 | `result` | 엔진 | 회차와 함께, 불변 |
| infosec_review | 보안성 검토 결과 기록 | `result` | IT(조직 절차 결과 기록) | 재검토마다 추가 |
| loaded_dataset | H1 변환 데이터셋 | `run_id` · `review_id` 고정 | IT(탑재 승인) | 반입 건당 1회, 불변 |

### 5-3 핵심 컬럼 설계 판단

- **원본 열이 없는 이유** — UC2 기본흐름 1 "민감 항목을 식별"에는 원본이 필요하지만, 원본을 이 DB에 두면 BR-OB-05가 운영 규칙에만 기대게 된다. 그래서 원본은 변환 엔진 안에서만 처리하고 이 스키마에는 변환 결과만 들어온다고 설계했다 [추론]. 엔진 쪽 원본 보관 여부와 위치는 §18-14에 남긴다.
- **회차(`transform_run`)를 따로 둔 이유** — G0은 "재선택·재변환 후 재점검" 루프다(SD_01 §9). 회차 없이 덮어쓰면 탑재된 값이 어느 점검을 통과했는지 알 수 없다. `loaded_dataset.run_id` 가 통과 회차를 고정한다.
- **`applied_treatment` 를 저장하는 이유** — D-03. `intake_field.treatment` 는 현재 선택이라 G0 뒤에 바뀐다.
- **`sensitivity_kind` 에 CHECK 를 걸지 않은 이유** — 원천이 "개인정보, 실거래가 **등**"이라 값 집합이 열려 있다. 식별 기준이 확정되면(§18-8) CHECK 를 추가한다.

---

## §6 B 시나리오·채점기준 저작

### 6-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 B ERD - 시나리오 채점기준 저작
entity "sop_document" as sd {
  * doc_id <<PK>>
  --
  * title
}
entity "sop_clause" as cl {
  * clause_id <<PK>>
  --
  * doc_id <<FK>>
  * clause_code
  * body
}
entity "scenario" as sc {
  * scenario_id <<PK>>
  --
  * code
  * title
  * job_family
}
entity "scenario_version" as sv {
  * version_id <<PK>>
  --
  * scenario_id <<FK>>
  * version_no
  * status
  * created_by <<FK>>
  published_by <<FK>>
  published_at
}
entity "task_candidate" as tc {
  * candidate_id <<PK>>
  --
  * job_family
  * task_name
}
entity "version_task" as vt {
  * version_task_id <<PK>>
  --
  * version_id <<FK>>
  * candidate_id <<FK>>
}
entity "scenario_mission" as sm {
  * mission_id <<PK>>
  --
  * version_id <<FK>>
  * mission_no
}
entity "scenario_step" as st {
  * step_id <<PK>>
  --
  * mission_id <<FK>>
  * step_no
  * version_task_id <<FK>>
  * step_type
  model_answer
  rubric_criteria
  rubric_max_score
}
entity "step_choice" as ch {
  * choice_id <<PK>>
  --
  * step_id <<FK>>
  * label
  next_step_id <<FK>>
  * is_terminal
}
entity "step_clause_link" as lk {
  * step_id <<PK>> <<FK>>
  * clause_id <<PK>> <<FK>>
}
entity "exception_case" as ec {
  * case_id <<PK>>
  --
  * version_id <<FK>>
  step_id <<FK>>
  * description
}
sd ||--o{ cl
sc ||--|{ sv
sv ||--o{ vt
tc ||--o{ vt
sv ||--o{ sm
sm ||--|{ st
vt ||--o{ st
st ||--o{ ch
ch }o--o| st : next_step
st ||--o{ lk
cl ||--o{ lk
sv ||--o{ ec
st |o--o{ ec
@enduml

### 6-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| sop_document · sop_clause | SOP 데이터셋(조문 원문) | `clause_code` · `body` | 데이터셋 적재(현업 감수) | 적재 후 참조. 개정 판 관리 `자료 없음`(§18-13) |
| scenario | 시나리오 정체성(판과 무관) | `code` UNIQUE · `title` · `job_family` | 전문가 | 장기 |
| scenario_version | H2 판 | `version_no` · `status` · `published_*` | 전문가 | 초안 → 게시 후 불변 |
| task_candidate · version_task | 후보 업무 · 판별 선정 | `task_name` / (판, 후보) UNIQUE | 전문가 | 판과 함께 |
| scenario_mission | 판 안의 미션 | `mission_no` | 전문가 | 판과 함께 |
| scenario_step | 단계 + 모범 답안 + Rubric | `step_type` · `model_answer` · `rubric_*` | 전문가 | 판과 함께, 게시 후 불변 |
| step_choice | 분기 선택지 | `next_step_id` · `is_terminal` | 전문가 | 판과 함께 |
| step_clause_link | 단계-조문 연결(G2·G5 대조 기준) | 복합 PK | 전문가 | 게시 후 불변 |
| exception_case | 예외 케이스(Edge Cases) | `description` | 전문가 | 판과 함께 |

### 6-3 핵심 컬럼 설계 판단

- **상태 머신을 2값으로 줄인 이유** — 화면 배지는 초안·게시 차단·게시·이전 판 넷이지만, 게시 차단은 "초안 + 미연결 단계 존재", 이전 판은 "게시 + 더 높은 게시 판 존재"로 계산된다(D-06). 저장하면 새 판 게시 때마다 옛 판 상태를 고쳐야 하고, 그 갱신이 빠지면 S3가 옛 판을 '게시'로 보여 준다.
- **판 불변** — SD_01 §8 "기존 실습 이력·채점 결과가 당시 판의 Rubric으로 해석되어야" [추론]. 게시 판의 단계 수정·삭제, 조문 연결 추가·삭제, 게시 → 초안 되돌리기를 트리거로 거부한다. 선택지·예외 케이스·미션의 불변은 애플리케이션 책임으로 남겼다(§15-4).
- **Rubric 을 단계 컬럼으로 둔 이유** — SD_02 S2 트리는 단계 행마다 Rubric 등록/미등록을 보인다. 단계와 1:1이라 별도 테이블은 조인만 늘린다. 기준·배점은 함께 있거나 함께 없다(CHECK).
- **G2 판정 위치** — 게시 전환 트리거(차단 강제)와 `v_version_display`(화면 사전 표시)가 같은 조건을 쓴다. 트리거는 판정이 아니라 **최후 방어선**이고, 화면이 쓰는 판정은 뷰 하나다. 두 식의 동치는 위반 시험 V04로 확인했다.

---

## §7 C 과정 편성·배정

### 7-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 C ERD - 과정 편성 배정
entity "app_user" as u {
  * user_id <<PK>>
  --
  job_family
}
entity "scenario_version" as sv {
  * version_id <<PK>>
}
entity "curriculum" as cu {
  * curriculum_id <<PK>>
  --
  * name
  * job_family
  * created_by <<FK>>
  * created_at
}
entity "curriculum_item" as ci {
  * curriculum_id <<PK>> <<FK>>
  * version_id <<PK>> <<FK>>
}
entity "training_session" as ts {
  * training_session_id <<PK>>
  --
  * curriculum_id <<FK>>
  * name
}
entity "session_assignment" as sa {
  * assignment_id <<PK>>
  --
  * training_session_id <<FK>>
  * trainee_id <<FK>>
  * assigned_by <<FK>>
  * assigned_at
}
u ||--o{ cu
cu ||--o{ ci
sv ||--o{ ci
cu ||--o{ ts
ts ||--o{ sa
u ||--o{ sa
@enduml

### 7-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| curriculum | 직무별 온보딩 과정 | `name` · `job_family` | HR | 편성 시 생성 |
| curriculum_item | 과정에 담긴 판(H3 → H2) | (과정, 판) PK | HR | '최신 게시 판으로 교체' 시 행 교체 |
| training_session | 트레이닝 세션 | `name` | HR | 기획 시 생성 |
| session_assignment | 신입사원 배정 = KPI·수료 판정 단위 | (세션, 신입사원) UNIQUE | HR | 배정 시 생성 |

### 7-3 핵심 컬럼 설계 판단

- **판 단위로 담는 이유** — S3 목록이 판·상태를 보이고 H3 무효 조건이 "게시 상태가 아닌 판"을 말한다. 시나리오 단위로 담으면 무효를 판정할 수 없다.
- **세션 일정·교육 기간 컬럼이 없는 이유** — SD_02 §7-2 "세션 일정·교육 기간 필드는 두지 않는다 — 교육 기간 종료 기준 `자료 없음`". 화면에 없는 컬럼은 만들지 않는다.
- **H3 무효를 트리거로 막지 않은 이유** — 게이트 승격 여부가 미정이다(SD_02 §13-8). 판정은 `v_curriculum_validity` 한 곳에 두고, 배정 저장 버튼 비활성은 애플리케이션이 이 뷰를 읽어 처리한다. 승격이 확정되면 `session_assignment` INSERT 트리거로 옮긴다(§18-10).

---

## §8 D 모의 실습·피드백

### 8-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 D ERD - 모의 실습 피드백
entity "practice_run" as pr {
  * run_id <<PK>>
  --
  * trainee_id <<FK>>
  * version_id <<FK>>
  * dataset_id <<FK>>
  assignment_id <<FK>>
  retry_of <<FK>>
  * started_at
  ended_at
  end_kind
}
entity "step_attempt" as sat {
  * attempt_id <<PK>>
  --
  * run_id <<FK>>
  * step_id <<FK>>
  choice_id <<FK>>
  * submitted_at
}
entity "step_input_value" as siv {
  * attempt_id <<PK>> <<FK>>
  * field_key <<PK>>
  --
  input_value
}
entity "clone_error_message" as cem {
  * error_code <<PK>>
  --
  * message_text
}
entity "validation_error" as ve {
  * attempt_id <<PK>> <<FK>>
  * field_key <<PK>>
  * error_code <<PK>> <<FK>>
}
entity "feedback_turn" as ft {
  * turn_id <<PK>>
  --
  * attempt_id <<FK>>
  * turn_no
  * turn_kind
  question_text
  * requested_at
  responded_at
  * timed_out
  is_correct <<derived>>
  guide_text
  next_action_text
}
entity "feedback_citation" as fc {
  * turn_id <<PK>> <<FK>>
  * clause_id <<PK>> <<FK>>
}
entity "sandbox_error" as se {
  * error_id <<PK>>
  --
  * error_ref_no
  * run_id <<FK>>
  last_attempt_id <<FK>>
  * occurred_at
}
entity "loaded_dataset" as ld {
  * dataset_id <<PK>>
}
entity "scenario_version" as sv {
  * version_id <<PK>>
}
entity "scenario_step" as st {
  * step_id <<PK>>
}
entity "sop_clause" as cl {
  * clause_id <<PK>>
}
sv ||--o{ pr
ld ||--o{ pr
pr |o--o{ pr : retry_of
pr ||--o{ sat
st ||--o{ sat
sat ||--o{ siv
sat ||--o{ ve
cem ||--o{ ve
sat ||--o{ ft
ft ||--o{ fc
cl ||--o{ fc
pr ||--o{ se
sat |o--o{ se
@enduml

### 8-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| practice_run | 실습 1회(H4 머리) | `version_id` · `dataset_id` 고정 · `retry_of` | 신입사원 | 시작 → 종료/재실습, 무제한 누적 |
| step_attempt | 단계 제출 시도 1회 | `step_id` · `choice_id` | 신입사원 | G4 재입력마다 새 행 |
| step_input_value | 클론 필드 입력값 | `field_key` · `input_value` | 신입사원 | 시도와 함께, 불변 |
| clone_error_message | 실제 프로그램 오류 원문 카탈로그 | `error_code` · `message_text` | 콘텐츠 적재 | 프로그램 UI 변경 시 갱신(BR-OB-09) |
| validation_error | 시도별 유효성 위반 = G4 판정 입력 | (시도, 필드, 코드) PK | 클론 샌드박스 | 시도와 함께, 불변 |
| feedback_turn | 피드백 엔진 호출 1회 | `turn_kind` · `timed_out` · 가이드·지침 | 피드백 엔진 · 신입사원(질문) | 제출·질문·재분석마다 추가 |
| feedback_citation | LLM 인용 조문(가공 없음) | (턴, 조문) PK | 피드백 엔진 | 턴과 함께 |
| sandbox_error | 화면 오류 기록(UC3 E3) | `error_ref_no` · `last_attempt_id` | 클론 샌드박스 | 발생 시 |

### 8-3 핵심 컬럼 설계 판단

- **재입력마다 시도 행을 새로 만드는 이유** — 위반 기록이 덮어쓰이지 않아야 Intent [핵심 데이터] 2의 "오입력 사례"가 쌓이고, G4 판정이 시도 단위로 단순해진다(위반 행이 있으면 차단). 피드백 턴은 위반이 없는 시도에만 붙는다(트리거, V15).
- **인용 조문을 원자료 그대로 저장하는 이유** — G5는 "인용 ⊆ 연결"의 판정이다. 엔진이 걸러 낸 결과만 저장하면 무엇이 막혔는지 감사할 수 없다. 판정은 `v_feedback_display` 한 곳이고, 불일치 턴의 가이드·지침은 뷰가 감춘다(U4).
- **판정 결과(`outcome`)를 저장하지 않는 이유** — 연결 조문은 게시 판에서 불변이므로 언제 계산해도 같다. 저장하면 같은 값을 두 곳에서 갖게 된다.
- **`retry_of` 와 반복 무제한** — BR-OB-07에 따라 (신입사원, 판)에 UNIQUE·횟수 제약을 **의도적으로** 두지 않는다. 재실습 연결만 남긴다.
- **보존 상태를 블롭으로 두지 않은 이유** — UC3 E3 "직전 단계 상태 보존"은 마지막 정상 시도(`last_attempt_id`)로 복원할 수 있다. 화면 상태를 통째로 저장하는 컬럼은 화면에 없다.

---

## §9 E 채점·이의

### 9-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 E ERD - 미션 채점 이의
entity "practice_run" as pr {
  * run_id <<PK>>
}
entity "scenario_mission" as sm {
  * mission_id <<PK>>
}
entity "scenario_step" as st {
  * step_id <<PK>>
  --
  * step_type
  rubric_max_score
}
entity "sop_clause" as cl {
  * clause_id <<PK>>
}
entity "mission_grading" as mg {
  * grading_id <<PK>>
  --
  * run_id <<FK>>
  * mission_id <<FK>>
  * submitted_at
  confirmed_at
}
entity "grading_line" as gl {
  * line_id <<PK>>
  --
  * grading_id <<FK>>
  * step_id <<FK>>
  * line_status
  * evaluator
  score <<derived>>
  deduction_reason <<derived>>
  basis_clause_id <<FK>>
}
entity "appeal" as ap {
  * appeal_id <<PK>>
  --
  * grading_id <<FK>>
  * filed_by <<FK>>
  * filed_at
  note
}
pr ||--o{ mg
sm ||--o{ mg
mg ||--o{ gl
st ||--o{ gl
cl |o--o{ gl
mg ||--o| ap
@enduml

### 9-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| mission_grading | 미션 최종 제출 1건 | (실습, 미션) UNIQUE · `confirmed_at` | 채점 서비스 · 신입사원(확인) | 제출 시 생성, 확인 시 고정 |
| grading_line | 단계별 점수 행 | `line_status` · `score` · `basis_clause_id` | 채점 서비스 · LLM 보조 | 채점 시 생성, 불변 |
| appeal | 판정 오류 신고 | `note` | 신입사원 | 신고 시 생성. 처리 열 없음(§18-2) |

### 9-3 핵심 컬럼 설계 판단

- **채점 상태 컬럼이 없는 이유** — D-10. 미채점은 "미션 Rubric 미완비", 서술 평가 보류는 "보류 행 존재", 이의 검토 대기는 "이의 행 존재"로 계산된다. 상태 컬럼을 두면 이의 신고·재채점 때 갱신을 빠뜨린 행이 KPI(S6)에 다른 숫자를 만든다(SD_01 §7-3).
- **G6을 미션 단위로 강제한 이유** — UC5 E1 "채점을 수행하지 않고 미채점 상태로 저장". 미션 안에 Rubric 없는 단계가 하나라도 있으면 그 미션의 채점 행 생성을 거부한다(트리거, V19). 부분 채점은 허용하지 않는다.
- **배점을 복사하지 않는 이유** — 분모 `rubric_max_score` 는 게시 판에서 불변이므로 조인으로 충분하다. 점수(분자)는 D-26으로 저장한다.
- **이의 1건 제한** — 처리 흐름이 정의되지 않아(§18-2) 같은 채점에 신고가 쌓이기만 한다. 그래서 UNIQUE 로 한 건만 받는다 [추론].

---

## §10 F 성과·수료

### 10-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 F ERD - 성과 수료
entity "session_assignment" as sa {
  * assignment_id <<PK>>
}
entity "completion_judgment" as cj {
  * judgment_id <<PK>>
  --
  * assignment_id <<FK>>
  * judged_by <<FK>>
  * judged_at
  * result <<derived>>
  criteria_ref
}
entity "judgment_unmet_item" as ju {
  * judgment_id <<PK>> <<FK>>
  * item_no <<PK>>
  --
  * item_text
}
entity "certificate_issue" as cis {
  * issue_id <<PK>>
  --
  * judgment_id <<FK>>
  * attempted_by <<FK>>
  * attempted_at
  * result
  external_ref
  failure_detail
}
sa ||--o{ cj
cj ||--o{ ju
cj ||--o{ cis
@enduml

### 10-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| completion_judgment | 수료 판정 1회(재판정 = 새 행) | `result` · `criteria_ref`(NULL) | HR(판정 요청) | 판정마다 추가, 불변 |
| judgment_unmet_item | 미충족 항목 | `item_text` | 교육 관리 서비스 | 판정과 함께 |
| certificate_issue | 발급 시도 1회(재시도 = 새 행) | `result` · `external_ref` | HR · 수료증 발급 시스템 회신 | 시도마다 추가 |

### 10-3 핵심 컬럼 설계 판단

- **판정·발급을 이력으로 쌓는 이유** — G8 해제가 "추가 실습 후 재판정", G9 해제가 "재시도"다(SD_01 §9). 덮어쓰면 해제 경로가 데이터에 남지 않는다. 최신 값은 D-19 뷰로 고른다.
- **`criteria_ref` 를 비워 두는 이유** — 수료 기준이 원천에 없다(UC6 비고). 컬럼은 두되 값은 지어내지 않는다(D7). 기준이 확정되면 기준 테이블을 만들고 FK 로 바꾼다.
- **`external_ref` 를 필수로 두지 않은 이유** — 발급 시스템 연동 방식·API가 `자료 없음`(§18-12).
- **'수료 처리 완료' 버튼** — SD_02 §10-2에 있지만 저장할 사건이 정의되지 않았다. 컬럼을 만들지 않고 §18-19에 남긴다.

---

## §11 G 공통 추적

### 11-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 영역 G ERD - 공통 추적 사용자 인증 게이트 요청
entity "app_user" as u {
  * user_id <<PK>>
  --
  * sso_subject
  * sso_login_id
  * display_name
  job_family
  * created_at
}
entity "user_role" as ur {
  * user_id <<PK>> <<FK>>
  * role <<PK>>
}
entity "auth_attempt" as aa {
  * auth_id <<PK>>
  --
  * sso_subject
  user_id <<FK>>
  * attempted_at
  * result
}
entity "gate_def" as gd {
  * gate_code <<PK>>
  --
  * gate_name
  * process_step
  * subject_type
  * release_type
  * standard_message
}
entity "gate_event" as ge {
  * event_id <<PK>>
  --
  * gate_code <<FK>>
  * subject_type
  * subject_id
  detail <<derived>>
  * raised_at
  cleared_at
  cleared_by <<FK>>
  open_flag <<derived>>
}
entity "work_request" as wr {
  * request_id <<PK>>
  --
  * event_id <<FK>>
  * request_kind
  * target_role
  target_user <<FK>>
  * requested_by <<FK>>
  * requested_at
}
entity "subject 대상 10종" as subj {
  * transform_run ~ certificate_issue
}
u ||--|{ ur
u |o--o{ aa
gd ||--o{ ge
u |o--o{ ge : cleared_by
ge ||--o{ wr
u |o--o{ wr : target_user
ge }o..o| subj : 다형 참조 subject_type subject_id
@enduml

### 11-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| app_user | SSO 사용자 | `sso_subject` UNIQUE · 비밀번호 열 없음 | SSO 최초 인증 시 생성 | 장기 |
| user_role | 역할(U8) | (사용자, 역할) PK | IT(접근 권한 통제) | 권한 변경 시 |
| auth_attempt | SSO 인증 시도 = G3 입력 | `result` | SSO 회신 | 시도마다 추가 |
| gate_def | G0~G9 정의·표준 문구 | `subject_type` · `release_type` | 기준 데이터 | 문구 개정 시만 |
| gate_event | 게이트 발생·해제 이력 | `subject_*` · `raised_at` · `cleared_at` · `open_flag` | 각 서비스(D-02 결과 변화 시) | 발생 시 생성, 해제 시 `cleared_*` 기록 |
| work_request | C2 B형 요청 = 작업 목록 항목 | (이벤트, 종류) UNIQUE | 요청 버튼을 누른 사용자 | 발송 시 생성, 처리 여부는 D-22 |

### 11-3 핵심 컬럼 설계 판단

- **다형 참조를 택한 이유** — 게이트 대상이 10개 테이블에 흩어져 있다. 게이트마다 FK 열을 두는 배타 아크는 NULL 열 10개가 생기고 게이트가 늘 때마다 스키마가 바뀐다. 대신 (1) `chk_ge_subject` CHECK 로 게이트-대상 유형을 1:1로 묶고(V30) (2) `v_gate_event_orphan` 주기 점검으로 고아 행을 찾는다(§15-3).
- **열린 이벤트 1건** — 표준 부분 인덱스가 없어 생성 컬럼 `open_flag` (열림=1, 해제=NULL)와 UNIQUE 를 조합했다. UNIQUE 는 NULL 을 중복으로 보지 않으므로 해제된 이력은 여러 건 남는다(V31).
- **G7은 벽** — 해제 주체가 없다(SD_01 §11-1). `chk_ge_g7_wall` 이 G7 해제 기록 자체를 거부하고(V29), `work_request` 종류에도 G7 요청이 없다(V33). 주체가 정해지면 두 제약을 함께 푼다.
- **G3의 해제 형태** — SD_02는 A형(본인 재인증)과 B형(IT 권한 확인)을 병기한다. `gate_def.release_type` 은 주된 형태인 `A` 로 두고, B형 요청은 `work_request.request_kind = 'access_check'` 로 표현한다.

---

## §12 근거 역추적 구현

"화면의 이 숫자가 어디서 왔는가"를 네 경로로 설계했다. 모든 SQL은 시험 데이터로 실행해 결과를 확인했다.

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 근거 역추적 경로
entity "S5-A 점수 7 / 10" as scr {
  * grading_line.score
}
entity "S6 채점 상태 정상 1" as kpi {
  * v_assignment_kpi.cnt_normal
}
entity "S4 대상자 김**" as clone {
  * v_loaded_value.transformed_value
}
entity "S6 차단 G8" as g8 {
  * v_gate_judgment
}
entity "scenario_step" as st {
  * rubric_max_score
}
entity "sop_clause" as cl {
  * clause_code
}
entity "scenario_version" as sv {
  * version_no
}
entity "practice_run" as pr {
  * run_id
}
entity "mission_grading" as mg {
  * grading_id
}
entity "loaded_dataset" as ld {
  * run_id
  * review_id
}
entity "residual_check" as rc {
  * result
}
entity "infosec_review" as ir {
  * result
}
entity "gate_event" as ge {
  * raised_at
}
entity "work_request" as wr {
  * request_kind
}
scr ||--|| st : 경로1 분모
scr }o--o| cl : 경로1 근거 조문
st }o--|| sv : 경로1 판
kpi ||--o{ pr : 경로2
pr ||--o{ mg : 경로2
clone }o--|| ld : 경로3
ld ||--|{ rc : 경로3 G0 통과
ld ||--|| ir : 경로3 G1 통과
g8 ||--o{ ge : 경로4 이력
ge ||--o{ wr : 경로4 요청
@enduml

**경로 1 — S5-A 점수 `7 / 10` · 감점 사유 · 근거 조문 → 판·Rubric·조문**

```sql
SELECT u.display_name_masked, sc.code, sv.version_no, m.mission_no, st.step_no, st.step_type,
       gl.score, st.rubric_max_score, gl.deduction_reason, cl.clause_code, gs.display_status
FROM grading_line gl
JOIN mission_grading g    ON g.grading_id = gl.grading_id
JOIN v_grading_status gs  ON gs.grading_id = g.grading_id
JOIN practice_run r       ON r.run_id = g.run_id
JOIN v_user_public u      ON u.user_id = r.trainee_id
JOIN scenario_step st     ON st.step_id = gl.step_id
JOIN scenario_mission m   ON m.mission_id = st.mission_id
JOIN scenario_version sv  ON sv.version_id = m.version_id
JOIN scenario sc          ON sc.scenario_id = sv.scenario_id
LEFT JOIN sop_clause cl   ON cl.clause_id = gl.basis_clause_id
WHERE gl.grading_id = :grading_id AND st.step_no = :step_no;
```

실행 결과: `김** | 급여-01 | 1 | 1 | 2 | form | 7 | 10 | 근무 일수 오입력 | 급여-3-2 | appeal_pending`. 판이 고정돼 있어 시나리오가 새 판으로 갱신된 뒤에도 같은 분모와 같은 조문이 나온다(D4).

**경로 2 — S6 KPI `채점 상태 정상 1` → 실습 → 채점 행**

```sql
SELECT k.assignment_id, k.cnt_normal, r.run_id, sv.version_no, gs.grading_id, gs.grading_status,
       COUNT(gl.line_id) AS line_count
FROM v_assignment_kpi k
JOIN practice_run r       ON r.assignment_id = k.assignment_id
JOIN scenario_version sv  ON sv.version_id = r.version_id
JOIN v_grading_status gs  ON gs.run_id = r.run_id
LEFT JOIN grading_line gl ON gl.grading_id = gs.grading_id
WHERE k.assignment_id = :assignment_id
GROUP BY k.assignment_id, k.cnt_normal, r.run_id, sv.version_no, gs.grading_id, gs.grading_status;
```

**경로 3 — S4 클론 화면 `김**` → 탑재 데이터셋 → G0·G1 통과 증거**

```sql
SELECT lv.field_name, lv.transformed_value, lv.applied_treatment, b.batch_code, tr.run_no,
       (SELECT COUNT(*) FROM residual_check c WHERE c.run_id = d.run_id AND c.result = 'pass') AS checks_passed,
       ir.result AS infosec_result, d.loaded_at
FROM practice_run r
JOIN loaded_dataset d  ON d.dataset_id = r.dataset_id
JOIN v_loaded_value lv ON lv.dataset_id = d.dataset_id
JOIN transform_run tr  ON tr.run_id = d.run_id
JOIN intake_batch b    ON b.batch_id = d.batch_id
JOIN infosec_review ir ON ir.review_id = d.review_id
WHERE r.run_id = :run_id;
```

실행 결과: `거래처 담당자 | 김** | mask | DS-0007 | 2 | 2 | pass`. 1회차(잔존 검출)가 아니라 2회차 값이 노출됨을 보인다.

**경로 4 — S6 `차단 G8` 블록 → 발생 이력 · 요청 · 현재 판정**

```sql
SELECT e.gate_code, gd.standard_message, e.raised_at, e.cleared_at, w.request_kind, w.target_role,
       CASE WHEN j.subject_id IS NULL THEN 'released' ELSE 'blocked' END AS judged_now
FROM gate_event e
JOIN gate_def gd ON gd.gate_code = e.gate_code
LEFT JOIN work_request w ON w.event_id = e.event_id
LEFT JOIN v_gate_judgment j
       ON j.gate_code = e.gate_code AND j.subject_type = e.subject_type AND j.subject_id = e.subject_id
WHERE e.subject_type = 'completion_judgment' AND e.subject_id = :judgment_id;
```

`judged_now` 가 `released` 인데 `cleared_at` 이 NULL 이면 해제 기록이 빠진 것이다 — 이 쿼리가 이력과 판정의 어긋남을 찾는 점검이기도 하다.

---

## §13 게이트의 데이터 표현

판정은 전부 `v_gate_judgment` 한 곳이다. 트리거는 판정이 아니라 쓰기 경로의 최후 방어선이다.

| 게이트 | 판정 근거 데이터 | 차단 구현 | 해제 기록 |
|:--:|---|---|---|
| G0 잔존 민감정보 | 최근 `transform_run` 의 `residual_check.result = 'residual'` (`v_intake_status = blocked_g0`) | `trg_loaded_dataset_bi` — 잔존·미점검 회차 탑재 거부(V02) | 새 회차 전건 통과 → `gate_event.cleared_at` · `cleared_by` = IT |
| G1 보안성 검토 | 최근 `infosec_review.result = 'fail'` (`held_g1`) | 같은 트리거 — 미통과 검토로 탑재 거부(V03) | 새 `infosec_review` 통과 행 → 해제. 요청 `infosec_rereview` |
| G2 조문 미연결 | 초안 판에 `step_clause_link` 없는 단계 (`publish_blocked_g2`) | `trg_version_bu` — 게시 전환 거부(V04) | 연결 추가 → 해제. 발생 시 `detail` 에 미연결 단계 번호 |
| G3 SSO 인증 실패 | `sso_subject` 별 최신 `auth_attempt.result = 'fail'` | 인증 미들웨어(애플리케이션) — DB 밖 진입 통제 | 다음 성공 시도 → 해제. 요청 `access_check` → IT |
| G4 유효성 위반 | `validation_error` 가 있는 `step_attempt` | `trg_feedback_bi` — 위반 시도에 피드백 생성 거부(V15) · 제출 버튼 비활성 | 위반 없는 새 시도 → 이전 시도 이벤트 해제 |
| G5 인용 조문 불일치 | `v_feedback_display.outcome = 'mismatch'` | 같은 뷰가 가이드·지침을 NULL 로 감춘다 | `reanalysis` 턴이 `matched` → 해제(엔진, `cleared_by` NULL) |
| G6 Rubric 미등록 | `v_mission_rubric.rubric_complete = 0` 인 미션의 채점 | `trg_grading_line_bi` — 채점 행 생성 거부(V19) | 새 판 게시 후 재채점 — 트리거 `자료 없음`(§18-3). 요청 `rubric_register` → 전문가 |
| G7 서술 평가 실패 | `grading_line.line_status = 'withheld'` | CHECK `chk_gl_withheld` · `chk_gl_withheld_llm` — 보류 행은 점수 없음·LLM 평가만(V23·V24) | **기록 불가** — `chk_ge_g7_wall` (V29). 해제 주체 없음 |
| G8 수료 기준 미충족 | `v_latest_judgment.result = 'unmet'` | `trg_issue_bi` — 발급 시도 거부(V27) | 재판정 `met` 행 → 해제. 요청 `extra_practice` → 신입사원 |
| G9 발급 연동 실패 | 판정별 최신 `certificate_issue.result = 'failed'` | 같은 트리거 — 발급 완료 뒤 재발급 거부(V28) | 재시도 `issued` 행 → 해제(HR [추론]) |

**게이트 이벤트 기록 규칙** [추론] — 서비스는 쓰기 트랜잭션 끝에서 `v_gate_judgment` 를 대상 범위로 다시 읽어 (1) 새로 나타난 (게이트, 대상)에 `gate_event` 를 INSERT 하고 (2) 사라진 대상의 열린 이벤트에 `cleared_at` 을 적는다. 판정식을 서비스 코드에 다시 쓰지 않는다.

---

## §14 IPO·UI 대 테이블 사상

### 14-1 IPO 단계 → 테이블

| IPO | 단계 | 쓰는 테이블 | 읽는 테이블·뷰 |
|:--:|---|---|---|
| 0.1 · 0.1A | 반입·식별 / 전량 합성 | `intake_batch` · `intake_source` · `intake_field` | — |
| 0.2 | 처리 방식 선택·변환 | `intake_field.treatment` · `transform_run` · `masked_value` | `intake_field` |
| 0.3 | 잔존 점검 (G0) | `residual_check` · `gate_event` | `v_intake_status` |
| 0.4 | 탑재 승인 (G1, H1) | `infosec_review` · `loaded_dataset` · `work_request` | `v_intake_status` |
| 1.1 | 작성 시작·갱신 진입 | `scenario` · `scenario_version`(새 판) | `v_version_display` |
| 1.2 | 핵심 업무 선정 | `task_candidate` · `version_task` | `v_version_display.selected_task_count` |
| 1.3 | 트리 작성·검증 | `scenario_mission` · `scenario_step` · `step_choice` | `v_step_authoring` |
| 1.4 | 조문 연결 | `step_clause_link` | `sop_clause` |
| 1.5 | 예외·모범 답안·Rubric | `exception_case` · `scenario_step.model_answer` · `rubric_*` | — |
| 1.6 | 게시 (G2, H2) | `scenario_version.status` · `published_*` · `gate_event` | `v_version_display` |
| 2.1 | 커리큘럼 편성 | `curriculum` · `curriculum_item` | `v_version_display` · `v_curriculum_validity` |
| 2.2 | 세션·배정 (H3) | `training_session` · `session_assignment` | `v_user_public` |
| 3.1 | SSO 인증 (G3) | `auth_attempt` · `app_user` · `gate_event` | `v_gate_judgment` |
| 3.2 | 시나리오 선택 | `practice_run` | `v_current_version` · `session_assignment` |
| 3.3 | 입력·검증 (G4, E3) | `step_attempt` · `step_input_value` · `validation_error` · `sandbox_error` | `v_loaded_value` · `clone_error_message` |
| 3.4 | 분기 선택 | `step_attempt.choice_id` | `step_choice` |
| 3.5 | 제출·근거 수집 | `feedback_turn` | `step_clause_link` · `sop_clause` |
| 3.6 | LLM 요청 (E1) | `feedback_turn.responded_at` · `timed_out` | — |
| 3.7 | 인용 검증 (G5) | `feedback_citation` · `gate_event` | `v_feedback_display` |
| 3.8 | 피드백 표시 (A1·A2) | `feedback_turn.is_correct` · `question_text` | `v_feedback_display` |
| 3.9 | 최종 제출·Rubric 조회 (G6) | `mission_grading` · `gate_event` · `work_request` | `v_mission_rubric` |
| 3.10 | 객관 항목 채점 | `grading_line`(rule) | `scenario_step` |
| 3.11 | 서술 보조 평가 (G7) | `grading_line`(llm, withheld) · `gate_event` | `step_clause_link` |
| 3.12 | 결과 확인·이의 | `appeal` | `v_grading_status` |
| 3.13 | 채점 결과 저장 | `mission_grading.confirmed_at` | — |
| 3.14 | 종료·재실습 (H4) | `practice_run.ended_at` · `end_kind` · 새 `practice_run.retry_of` | — |
| 4.1 | KPI 조회 | — | `v_assignment_kpi` |
| 4.2 | 수료 판정 (G8) | `completion_judgment` · `judgment_unmet_item` · `gate_event` · `work_request` | `v_latest_judgment` |
| 4.3 | 발급 (G9, H5) | `certificate_issue` · `gate_event` | `v_assignment_kpi` |

### 14-2 UI 컴포넌트 → 테이블

| 컴포넌트·영역 | 화면 | 테이블·뷰 |
|---|---|---|
| C1 진행 레일 | 전 화면 | `v_gate_judgment` (+ 애플리케이션 진행 위치) |
| C2 게이트 차단 블록 | S0·S1·S2·S4·S5·S6 | `v_gate_judgment` · `gate_def` · `gate_event` · `work_request` |
| C3 근거 조문 칩·드로어 | S2·S4·S5-A | `sop_clause` · `sop_document` · `step_clause_link` · `scenario_version` |
| C4 사유 붙은 비활성 버튼 | 전 화면 | `v_gate_judgment` · `gate_def.standard_message` |
| C5 상태 배지 | S1·S2·S3·S5·S6 | `v_intake_status` · `v_version_display` · `v_grading_status` · `v_assignment_kpi` |
| C6 마스킹 값 셀 | S1·S4 | `masked_value` (S4는 `v_loaded_value`) |
| S0 작업 목록 | S0 | D-16: `session_assignment` · `v_version_display` · `work_request` · `v_intake_status` · `v_grading_status` |
| S3 무효 차단 블록 | S3 | `v_curriculum_validity` |
| S4 디지털 사수 패널 | S4 | `v_feedback_display` · `feedback_citation` |
| S4 전역 오류 띠 | S4 | `sandbox_error` |
| S5-B 예외 목록 | S5-B | `v_grading_status` · `v_user_public` · `scenario_version` · `scenario_mission` |
| S6 KPI 표 | S6 | `v_assignment_kpi` · `v_user_public` · `judgment_unmet_item` |

### 14-3 UC 사후조건 → 컬럼 변화

| UC | 사후조건 | 테이블·컬럼 변화 |
|:--:|---|---|
| UC1 | 시나리오 트리·조문 연결·모범 답안·Rubric이 '게시' 상태로 저장 | `scenario_version.status` draft→published · `published_at` · `published_by` 채워짐. `scenario_step`(모범 답안·Rubric) · `step_clause_link` · `step_choice` 행이 그 판에 고정 |
| UC2 | 민감 항목이 제거·변환된 데이터만 탑재 | `loaded_dataset` 1행 INSERT(통과 회차 `run_id` · `review_id`). 노출은 `v_loaded_value` 로만 |
| UC3 | 입력·분기·피드백·채점 결과가 실습 이력으로 저장 [추론] | `practice_run`(+ `ended_at` · `end_kind`) · `step_attempt` · `step_input_value` · `validation_error` · `feedback_turn` · `mission_grading` |
| UC4 | 근거 조문 매칭 피드백 표시, 피드백 이력 [추론] | `feedback_turn` · `feedback_citation` INSERT. 표시는 `v_feedback_display.outcome = 'matched'` 일 때만 |
| UC5 | 채점 결과 저장, UC6 집계에 사용 | `mission_grading` · `grading_line` INSERT · `confirmed_at` 채워짐(A1이면 `appeal` INSERT). `v_assignment_kpi` 에 반영 |
| UC6 | 커리큘럼·배정 저장, 수료자에게 발급 요청 | `curriculum` · `curriculum_item` · `training_session` · `session_assignment` INSERT · `completion_judgment` (result=met) · `certificate_issue` INSERT |

---

## §15 무결성 제약과 인덱스

### 15-1 UNIQUE

| 제약 | 테이블(컬럼) | 의미 |
|---|---|---|
| uq_app_user_sso | app_user(sso_subject) | SSO 주체 1명 = 사용자 1명 (BR-OB-08) |
| uq_intake_batch_code · uq_intake_source · uq_intake_field | 반입 건 번호 · (건, 원천 종류) · (건, 항목) | S1 식별자 |
| uq_transform_run · uq_masked_value · uq_residual_check | (건, 회차) · (회차, 항목, 레코드) · (회차, 원천) | 회차 단위 고정 |
| uq_loaded_dataset_batch | loaded_dataset(batch_id) | H1: 반입 건당 탑재 1회 |
| uq_scenario_code · uq_scenario_version | 시나리오 코드 · (시나리오, 판 번호) | H2 판 식별 |
| uq_version_task · uq_scenario_mission · uq_scenario_step | 판별 업무 선정 · 미션 번호 · 단계 번호 | S2 트리 식별 |
| uq_session_assignment | (세션, 신입사원) | 중복 배정 방지 |
| uq_feedback_turn | (시도, 회차) | 대화 순서 |
| uq_sandbox_error_ref | 오류 기록 번호 | §12 화면 표시 번호 |
| uq_mission_grading · uq_grading_line | (실습, 미션) · (채점, 단계) | 최종 제출 1회 · 단계별 1행 |
| uq_appeal_grading | appeal(grading_id) | 이의 1건 [추론] |
| uq_ge_open | gate_event(gate_code, subject_type, subject_id, open_flag) | 대상별 열린 게이트 1건 (생성 컬럼 이용) |
| uq_work_request | (이벤트, 요청 종류) | C2 B형 중복 발송 방지 |

**의도적으로 두지 않은 UNIQUE** — `practice_run(trainee_id, version_id)`: BR-OB-07 무제한 반복.

### 15-2 CHECK

코드값 집합 CHECK(`chk_*_job` · `chk_*_result` · `chk_*_kind` 등)는 DDL에 각 BR·UC 주석과 함께 있다. 업무 의미가 있는 것만 적는다.

| 제약 | 식 요지 | 구현 규칙 |
|---|---|---|
| chk_field_treatment · chk_applied_treatment | IN ('mask','synthetic') | BR-OB-05 — 원본 유지 값 없음 |
| chk_version_published_meta | 게시 ⇔ 게시자·게시 시각 존재 | UC1 사후조건 |
| chk_step_type | IN ('branch','form','narrative') | BR-OB-02 유형 구분 |
| chk_step_rubric_pair | 기준·배점 동시 존재, 배점 > 0 | BR-OB-06 |
| chk_choice_terminal | 종단 선택지는 다음 단계 없음 | UC1 기본흐름 3 [추론] |
| chk_run_end | 종료 시각 ⇔ 종료 구분 | UC3 기본흐름 7 · A1 |
| chk_turn_question · chk_turn_timeout · chk_turn_correct | 질문 턴은 질문 있음 · 시간 초과면 응답 본문 없음 · 정답이면 교정 가이드 없음 | UC4 A2 · E1 · A1 |
| chk_gl_withheld · chk_gl_withheld_llm | 보류 행은 점수·사유·조문 없음 · 보류는 LLM 평가만 | UC5 E2 · G7 · BR-OB-02 |
| chk_auth_success_user | 성공이면 사용자 식별 | BR-OB-08 |
| chk_ge_subject · chk_ge_g7_wall | 게이트-대상 유형 1:1 · G7 해제 기록 금지 | SD_01 §9 |
| chk_wr_kind | 요청 종류 4개(G1·G3·G6·G8) | SD_02 U2 · §11 사상 규칙 3 |

### 15-3 다형 참조 점검

`gate_event.(subject_type, subject_id)` 는 FK 를 걸 수 없다. 유형은 `chk_ge_subject` 가 묶고, 존재는 아래 뷰를 **일 1회 이상** [추론] 조회해 0건인지 확인한다.

```sql
SELECT * FROM v_gate_event_orphan;   -- 결과가 1건이라도 있으면 대상 행이 삭제된 이벤트
```

뷰 본문은 10개 대상 테이블 각각에 `NOT EXISTS` 를 거는 형태다(DDL 참조). 시험 데이터에서 0건을 확인했다. 대상 테이블들은 업무상 삭제하지 않는 이력 테이블이므로 고아가 생기면 운영 사고로 다룬다 [추론].

### 15-4 업무규칙별 대응 제약

| BR | 규칙 | 대응 제약 | 강제 위치 | CHECK 가 아닌 이유 |
|---|---|---|---|---|
| BR-OB-01 | 직무별 핵심 업무 3~5가지 한정 | `v_version_display.selected_task_count` → 5 초과 경고 | **애플리케이션(경고만)** | 다중 행 조건이고, UC1 E1이 차단이 아니라 경고다. 규칙("한정")과 예외 처리 강도가 어긋나 미확정(§18-7) |
| BR-OB-02 | 서술형 100% 평가 지양 | `chk_step_type` · `trg_version_bu`(서술만으로 된 판 게시 거부, V05) · `chk_gl_withheld_llm` | CHECK + 트리거 | 판 전체 구성은 다중 행 조건 |
| BR-OB-03 | SOP 조문 근거·매칭 강제 | `trg_version_bu`(미연결 게시 거부, V04) · `trg_grading_line_bi`(근거 조문은 연결 조문, V21) · `v_feedback_display`(G5) | 트리거 + 뷰 | 조문 연결 존재·소속은 다른 테이블 조건 |
| BR-OB-04 | 클론 검증 규칙 실제와 동일 | 오류 원문 카탈로그 FK `fk_verr_code` · `trg_feedback_bi`(위반 시도 진행 거부, V15) | 검증 규칙 실행은 **애플리케이션**(클론 UI), 결과 기록·진행 차단은 DB | 검증 규칙 자체가 대상 프로그램 로직이라 DB 밖 |
| BR-OB-05 | 변환 후에만 탑재 | 원본 열 없음 · `chk_field_treatment` · `chk_applied_treatment`(V01) · `trg_loaded_dataset_bi`(V02·V03) · 노출 뷰 `v_loaded_value` | 스키마 구조 + CHECK + 트리거 + 뷰 | 점검 전건 통과·보안성 검토 통과는 다중 행 조건 |
| BR-OB-06 | Rubric 기준 채점 | `chk_step_rubric_pair`(V10) · `trg_grading_line_bi`(미완비 미션 채점 거부 V19, 배점 초과 거부 V20) | CHECK + 트리거 | 배점은 다른 테이블 값 |
| BR-OB-07 | 무제한 반복 실습 | **제약 없음(의도)** — 횟수 UNIQUE 를 두지 않음 · `retry_of` 연결 | — | 금지가 아니라 허용 규칙 |
| BR-OB-08 | SSO 연동 접근 통제 | 비밀번호 열 없음 · `uq_app_user_sso` · `chk_auth_success_user`(V35) · `user_role` | 인증 자체는 **애플리케이션**(SSO 미들웨어) | DB 는 인증 수단이 아니다 |
| BR-OB-09 | UI 변경·규정 개정 시 콘텐츠 갱신 | 새 판 생성 · `trg_version_bu`(게시 판 되돌리기 거부 V07) · `trg_step_bu/bd`(V08) · `trg_link_bi/bd`(V09) | 트리거. 선택지·미션·예외 케이스 불변은 **애플리케이션** | 판 상태는 다른 테이블 값. 트리거를 전 테이블로 넓히지 않은 것은 분량 판단 [추론] |
| (H2) | 신규 실습은 현재 게시 판으로만 | `trg_run_bi`(V12) | 트리거 | 현재 판은 다중 행 판정 |
| (H4) | 실습 이력의 판 정합 | `trg_attempt_bi`(V13·V14) · `trg_grading_bi` · `trg_grading_line_bi`(V25) | 트리거 | 소속 판이 다른 테이블 경로 |
| (G8·G9) | 충족 판정만 발급, 발급 후 재발급 금지 | `trg_issue_bi`(V27·V28) | 트리거 | 최신 판정은 다중 행 판정 |

### 15-5 위반 거부 확인 (실행 검증 ③)

MariaDB 12.0.2, 시험 데이터 적재 뒤 각 위반 문을 `START TRANSACTION … ROLLBACK` 안에서 실행했다. 35건 모두 **노린 제약**에 걸려 거부됐다. 처음 실행에서 다른 제약에 먼저 걸린 4건(V21·V23·V24·V25)은 준비 데이터를 따로 만들어 해당 제약만 걸리도록 다시 시험했다.

| # | 시도 | 거부한 제약 |
|:--:|---|---|
| V01 | 처리 방식 `original` | chk_field_treatment |
| V02 | 잔존 회차 탑재 | trg_loaded_dataset_bi (G0) |
| V03 | 보안성 미통과 탑재 | trg_loaded_dataset_bi (G1) |
| V04 | 조문 미연결 판 게시 | trg_version_bu (G2) |
| V05 | 서술만 있는 판 게시 | trg_version_bu (BR-OB-02) |
| V06 | 게시자 없는 게시 판 | chk_version_published_meta |
| V07 | 게시 판 → 초안 | trg_version_bu (BR-OB-09) |
| V08 | 게시 판 단계 수정 | trg_step_bu |
| V09 | 게시 판 조문 연결 삭제 | trg_link_bd |
| V10 | Rubric 기준만 등록 | chk_step_rubric_pair |
| V11 | 종단인데 다음 단계 지정 | chk_choice_terminal |
| V12 | 이전 판으로 실습 시작 | trg_run_bi (H2) |
| V13 | 다른 판 단계 제출 | trg_attempt_bi |
| V14 | 다른 단계 선택지 | trg_attempt_bi |
| V15 | 위반 시도에 피드백 | trg_feedback_bi (G4) |
| V16 | 질문 없는 질문 턴 | chk_turn_question |
| V17 | 시간 초과 턴에 응답 | chk_turn_timeout |
| V18 | 정답인데 교정 가이드 | chk_turn_correct |
| V19 | Rubric 미완비 미션 채점 | trg_grading_line_bi (G6) |
| V20 | 배점 초과 점수 | trg_grading_line_bi (BR-OB-06) |
| V21 | 연결 안 된 근거 조문 | trg_grading_line_bi (BR-OB-03) |
| V22 | 객관 항목 평가 보류 | trg_grading_line_bi (G7) |
| V23 | 규칙 채점의 평가 보류 | chk_gl_withheld_llm |
| V24 | 보류 행에 점수 | chk_gl_withheld |
| V25 | 다른 미션 단계 채점 | trg_grading_line_bi (H4) |
| V26 | 같은 채점 이의 2건 | uq_appeal_grading |
| V27 | 미충족 판정으로 발급 | trg_issue_bi (G8) |
| V28 | 발급 완료 뒤 재발급 | trg_issue_bi (G9) |
| V29 | G7 해제 기록 | chk_ge_g7_wall |
| V30 | G2 이벤트 대상이 단계 제출 | chk_ge_subject |
| V31 | 같은 대상 열린 G8 2건 | uq_ge_open |
| V32 | 같은 요청 중복 발송 | uq_work_request |
| V33 | G7 재평가 요청 생성 | chk_wr_kind |
| V34 | 종료 구분만 있고 종료 시각 없음 | chk_run_end |
| V35 | SSO 성공인데 사용자 없음 | chk_auth_success_user |

대조군: 정상 준비 경로(V00)와 서술 항목 정상 보류(V36)는 통과했다. 정상 보류 뒤 `v_grading_status` 는 `narrative_withheld_g7` 를 돌려줬다.

### 15-6 인덱스

FK·UNIQUE 가 만드는 인덱스 외에 조회 경로용으로 8개를 둔다.

| 인덱스 | 컬럼 | 쓰는 곳 |
|---|---|---|
| ix_auth_subject_time | auth_attempt(sso_subject, attempted_at) | G3 최신 시도 |
| ix_version_status | scenario_version(scenario_id, status, version_no) | `v_current_version` |
| ix_run_trainee | practice_run(trainee_id, version_id) | S0 작업 목록 · KPI |
| ix_attempt_run_step | step_attempt(run_id, step_id) | S4 단계 진행 |
| ix_cj_assignment_time | completion_judgment(assignment_id, judged_at) | `v_latest_judgment` |
| ix_issue_judgment_time | certificate_issue(judgment_id, attempted_at) | G9 최신 시도 |
| ix_ge_subject | gate_event(subject_type, subject_id) | 경로 4 · 고아 점검 |
| ix_ge_open | gate_event(gate_code, open_flag) | 열린 게이트 목록 |

---

## §16 보존·마스킹·감사

| 구분 | 설계 | 근거 |
|---|---|---|
| 업무 데이터 원본 | **저장하지 않는다.** `masked_value` 에 변환 값만, 처리 방식은 `mask`·`synthetic` 뿐 | BR-OB-05 · Intent [핵심 활동] 4 · Intent [핵심 이네이블러] 3 |
| 업무 데이터 노출 | 샌드박스는 `v_loaded_value` 로만 읽는다 — 탑재된 회차만 나간다 | H1 무효 조건 · SD_02 U6 |
| 사용자 개인정보 | `app_user.display_name` · `sso_login_id` 는 저장(SSO 속성), 화면 조회는 `v_user_public`(마스킹) 하나로 한다. 애플리케이션 계정에는 `app_user` 원표 SELECT 권한을 주지 않고 뷰 권한만 준다 [추론] | SD_02 §1 표기 규약(`김**` · `***@***.kr`) |
| 마스킹 뷰 구현 | 복호화·세션 변수 없이 문자열 함수만 쓴다. 표준 `||` 대신 `CONCAT` (MariaDB 기본 모드 이탈, DDL 이탈 기록 3) | 생성 규약 실측 사례 |
| 외부 반출 감사 — LLM | 외부 LLM 호출 1회 = `feedback_turn` 1행(요청 시각·응답 시각·시간 초과). 프롬프트 원문은 화면에 없어 저장하지 않는다. 외부 API를 쓰면 반출 내용 보관이 필요한지 §18-17 | Intent [핵심 이네이블러] 1 · Intent [핵심 파트너] 3 |
| 외부 반출 감사 — 수료증 | 발급 요청 1회 = `certificate_issue` 1행(시도자·시각·결과·회신 번호) | UC6 기본흐름 5 · E2 |
| 게이트 감사 | `gate_event` 발생·해제 이력 + `detail` 사유 사본(D-20) + `work_request` | SD_01 §9 · SD_02 U2 |
| 보존 기간 | **자료 없음 — 확인 필요.** 실습 이력(D·E), 탑재 데이터(A), 인증 기록(`auth_attempt`), 게이트 이력 모두 정하지 않았다. 삭제 작업·파티션 설계는 기간이 확정된 뒤에 한다 | UC3 비고 · SD_01 §11-10 |
| 열람 권한 | 역할(`user_role`)까지만 모델링. 실습 이력을 누가 어디까지 보는지는 미확정 | SD_02 §13-14 |

---

## §17 DDL 전문

전문은 별도 파일 **`ddbm_ddl.sql`** 에 있다. 구성:

| 순서 | 블록 | 내용 |
|:--:|---|---|
| 1 | 머리 주석 | 검증 환경 · 위상 순서 · 이탈 기록 5건 · 상수 미기재 선언 |
| 2 | G 공통 기반 | `app_user` → `user_role` → `auth_attempt` → `gate_def` |
| 3 | A → B → C → D → E → F | FK 위상 순서(참조되는 테이블이 먼저) |
| 4 | G 게이트 | `gate_event` → `work_request` (게이트는 모든 영역 뒤) |
| 5 | 인덱스 | `CREATE INDEX IF NOT EXISTS` 8개 |
| 6 | 트리거 12 | `DROP TRIGGER IF EXISTS` 뒤 `CREATE` — 각 BR·게이트 주석 |
| 7 | 뷰 14 | `CREATE OR REPLACE VIEW` |
| 8 | 기준 데이터 | `gate_def` 10행 — `INSERT … SELECT … WHERE NOT EXISTS` (멱등) |

**실행 검증 3종**

| 검증 | 방법 | 결과 |
|---|---|---|
| ① 무오류 실행 | 빈 DB에 전문 실행 | 통과 — 테이블 43 · 뷰 14 · 트리거 12 · gate_def 10행 |
| ② 멱등 | 연속 재실행 2회 + 시험 데이터 적재 뒤 재실행 1회 | 통과 — 오류 없음, gate_def 10행 유지 |
| ③ 위반 거부 | §15-5 | 35건 거부, 대조군 2건 통과 |

**DBMS 전용 구문(파일에 주석)** — `AUTO_INCREMENT`(IDENTITY 대체) · 트리거의 `DELIMITER` · `SIGNAL`(SQL/PSM 방언) · `CONCAT` · `SUBSTRING_INDEX` · `IF NOT EXISTS` · `OR REPLACE`. 다른 DBMS로 옮길 때 트리거 본문과 마스킹 뷰만 다시 쓰면 된다. 트리거가 뷰(`v_current_version` · `v_latest_judgment`)를 참조하는데, MariaDB는 실행 시점에 해석하므로 뷰를 뒤에 둬도 되지만 다른 DBMS에서는 뷰를 먼저 만들어야 한다(파일 주석).

**실행 중 논리 설계를 고친 곳**
1. `v_feedback_display` — 처음에는 불일치 턴에서 교정 가이드만 감췄으나, 시험에서 다음 행동 지침이 노출돼 판정 결과를 먼저 계산한 뒤 가이드·지침·정답 표시를 모두 `matched` 일 때만 내보내도록 고쳤다(U4 "AI 응답을 표시하지 않는다").
2. G6 — 처음에는 Rubric 없는 단계만 채점을 거부했으나 UC5 E1 "채점을 수행하지 않고"에 맞춰 미션 단위 거부로 바꾸고, `v_grading_status` 에 채점 진행 중(`grading`) 상태를 SD_02 §9-5 '채점중'으로 추가했다.

---

## §18 미해결·확인 필요

| # | 항목 | 스키마 영향 (현재 처리) | 출처 |
|:--:|---|---|---|
| 1 | G7 해제 주체 — 서술 항목을 누가 언제 재평가하는가 | `chk_ge_g7_wall` · `chk_wr_kind` 가 해제·요청을 막고 있다. 정해지면 두 제약을 푼다 | SD_01 §11-1 · UC5 E2 |
| 2 | 이의 제기 처리 주체·결과 반영 방식 | `appeal` 에 처리 열 없음 · 1건 제한 | UC5 비고 · SD_01 §11-5 |
| 3 | G6 "관리자" 신원 · Rubric 등록 뒤 재채점 트리거 | `user_role.admin` 만 둠. 재채점 경로 없음(새 판 게시 뒤 재실습만 가능) | SD_01 §11-6 |
| 4 | LLM 허용 응답시간 | `feedback_turn.timed_out` 만 저장, 임계값 상수 없음 | UC4 비고 · Intent [부정적 영향] 2 |
| 5 | 수료 기준 · KPI 정의 | `criteria_ref` NULL · D-17은 잠정 산식 | UC6 비고 · SD_01 §11-3 |
| 6 | 보존 기간(실습 이력·탑재 데이터·인증·게이트 이력) | 삭제·보관 설계 없음 | UC3 비고 · SD_01 §11-10 |
| 7 | BR-OB-01 "한정" 대 UC1 E1 "경고" | DB 제약 없음, 애플리케이션 경고 | SD_01 §11-4 · SD_02 §13-6 |
| 8 | 민감 항목 식별 기준 · 민감 구분 값 집합 · 마스킹/합성 선택 기준 | `sensitivity_kind` CHECK 없음 | UC2 비고 · SD_01 §11-8 |
| 9 | 신입사원 실습 목록 = 배정분인가 게시 전체인가 | `practice_run.assignment_id` NULL 허용 | SD_01 §11-14 · SD_02 §13-9 |
| 10 | H3 무효를 게이트로 승격할지 | 뷰 판정만, 트리거 없음 | SD_02 §13-8 |
| 11 | 대상 프로그램별 클론 필드 구성 · 오류 메시지 원문 데이터 | `field_key` 자유 문자열 · `clone_error_message` 비어 있음 | SD_02 §13-11 · Intent [핵심 데이터] 2 |
| 12 | 수료증 발급 시스템 연동 방식·API | `external_ref` NULL 허용 | UC6 비고 · SD_01 §11-11 |
| 13 | SOP 조문 개정 시 판 관리 — 조문 원문이 바뀌면 과거 근거 조문이 달라진다 | `sop_clause` 에 판 열 없음 [추론] | Intent [비용] 3 · BR-OB-09 |
| 14 | 변환 엔진의 원본 처리 위치·보관 여부 | 이 DB에 원본 없음을 전제로 함 [추론] | UC2 기본흐름 1 · BR-OB-05 |
| 15 | 보안성 검토 수행 주체·시점(탑재 전 매회인가) | `infosec_review` 를 반입 건 단위로 둠 | SD_01 §11-9 |
| 16 | Rubric 미등록 단계의 게시 차단 여부 | 게시 허용, G6에서 채점 거부 | SD_02 §13-7 |
| 17 | LLM 공급원 — 외부 API면 프롬프트 반출 내용 보관 필요 여부 | 호출 이력만 저장 | Intent [핵심 이네이블러] 1 · SD_01 §11-12 |
| 18 | 시스템 정식 명칭 | 파일명 약칭 `ddbm` 사용 | UC_00 §8 미해결 1 |
| 19 | S6 '수료 처리 완료' 버튼이 기록하는 사건 | 컬럼 없음 | SD_02 §10-2 |

---

## 부록 자가점검

- [x] SD_02 모든 표출 항목이 §2-1 전수표에 있다 — 화면 8벌 · 컴포넌트 C1~C6 · 72항목
- [x] 각 항목이 저장·유도·상수로 판정됐다 (§2-1 성격 열 · §2-2)
- [x] 유도 속성마다 산출식·입력 컬럼·산출 시점·구현 위치가 있다 — D-01~D-27
- [x] 같은 유도값을 두 곳에서 계산하지 않는다 — 상태 배지 4종·G5·KPI는 뷰 하나. G2는 뷰가 판정하고 트리거는 방어선(§6-3)
- [x] 저장하는 유도 속성 6건(D-03·D-14·D-20·D-23·D-26·D-27)에 고정 근거가 있다
- [x] UC 사후조건 6건 모두 테이블·컬럼 변화로 답했다 (§14-3)
- [x] SD_01 게이트 10건이 데이터로 표현되고 판정은 `v_gate_judgment` 한 곳이다 (§13)
- [x] BR-OB-01~09 모두 대응 제약과 강제 위치가 있다. 미강제 2건(BR-OB-01 경고, BR-OB-07 허용)은 사유를 적었다 (§15-4)
- [x] 역추적 경로 4개 모두 실제 조인 SQL이 있고 실행해 확인했다 (§12)
- [x] DDL 3종 검증 통과 — FK 위상 정렬 · 멱등 · 위반 거부 35건 (§15-5 · §17)
- [x] DBMS 전용 구문에 이유 주석을 달았다
- [x] 도면 10개 렌더 확인 — 렌더 서버 컴파일 HTTP 200 · image/svg+xml · Syntax Error 없음, 인코딩 URL 최대 1673자(4096자 이하). 지시에 따라 링크는 싣지 않았다
- [x] 보존기간·임계값·수료 기준을 지어내지 않고 §18에 남겼다
- [x] 이모지·긴 URL 노출 없음