# SD_04 아키텍처 설계서 — DDBM 캔버스 (디지털 사수 온보딩 시뮬레이터)

| 항목 | 값 |
|---|---|
| 입력 | `UC_00_개요_DDBM캔버스.md` · `UC_01`~`UC_06` 전건 · `SD_01_프로세스설계서_DDBM캔버스.md` (P0~P4 · 게이트 G0~G9 · 인계 H1~H5) · `SD_03_데이터베이스설계서_DDBM캔버스.md` (테이블 43 · 뷰 14 · 트리거 12) · `ddbm_ddl.sql` |
| 공통모듈 설계서 | 제공되지 않음 — §7 은 시스템 내부 공통 모듈(M01·M05·M13)로 그렸다 (§9-15) |
| 대상 시스템명 | 디지털 사수 온보딩 시뮬레이터 [추론] — 정식 명칭 `자료 없음 — 확인 필요` (UC_00 §8 미해결 1) |
| 표기 | ArchiMate 3.2 → PlantUML `archimate` 스탠다드 라이브러리 (§1-2) |
| 규모 | 모듈 13 (M01~M13) · 아키타입 9종 전부 사용 · 테이블 배정 43/43 · 쓰기 소유 중복 0 · 의존 간선 30 · 순환 0 · 도면 4 |
| 렌더 | 4개 도면 모두 렌더 서버 컴파일 확인(HTTP 200 · image/svg+xml · Syntax Error 없음 · 인코딩 URL 최대 1533자). 지시에 따라 렌더 링크는 싣지 않는다 — 최종 렌더는 플랫폼이 한다 |

표기 규약: 상류 문서에서 직접 확인되는 사실은 그대로 적고, 이 문서가 보탠 설계 판단에는 `[추론]` 을 붙인다. 상류에서 이미 `[추론]` 이던 항목은 그 표시를 유지한다.

---

## §1 목적과 표기

### 1-1 이 문서가 답하는 질문

| 질문 | 답하는 곳 |
|---|---|
| 테이블 43개 각각의 **쓰기 권한은 어느 모듈 하나**에 있는가 | §3 모듈 목록 · §6-1 |
| 유스케이스 6건 각각을 **어느 모듈이 주도**하는가 | §3-2 |
| 게이트 G0~G9 를 사이에 둔 두 행위가 **다른 모듈**로 갈렸는가 | §2-1 게이트 경계 판정표 |
| 모듈끼리 누가 누구를 부르는가, **순환은 없는가** | §6 · §6-1 |
| 모든 모듈이 쓰는 기능(인증·기준 데이터·게이트 기록)은 어떻게 참조되는가 | §7 |
| API 카탈로그의 입력이 될 **제공 인터페이스**는 무엇인가 | §8 |

### 1-2 ArchiMate 3.2 표기

**요소**

| 계층 | 매크로 | 이 문서에서의 쓰임 |
|---|---|---|
| Business | `Business_Actor` | UC_00 §4 Primary 액터 4 |
| Business | `Business_Process` | SD_01 프로세스 P0~P4 |
| Business | `Business_Event` | SD_01 게이트 G0~G9 (차단 사건) |
| Business | `Business_Service` · `Business_Object` | 이 문서에서는 쓰지 않음 |
| Application | `Application_Component` | 모듈 M01~M13 · 외부 시스템 3 (SSO · LLM 평가 엔진 · 수료증 발급 시스템) |
| Application | `Application_Service` | 공통 모듈이 실현하는 공통 기능 (§7) |
| Application | `Application_Function` · `Application_Interface` · `Application_DataObject` | 이 문서에서는 쓰지 않음 |
| Technology | `Technology_Node` · `Technology_Service` · `Technology_Artifact` | DDL 검증 DBMS · ddbm 스키마 · `ddbm_ddl.sql` |

**관계**

| 관계 | 매크로 | 의미 | 이 문서에서의 쓰임 |
|---|---|---|---|
| Assignment | `Rel_Assignment(a,b)` | 행위자가 프로세스를 수행 · 노드가 서비스를 제공 | 노드 → 스키마 서비스 |
| Realization | `Rel_Realization_Up(a,b)` | 하위가 상위를 실현 | 아티팩트 → 스키마 · 공통 모듈 → 공통 기능 |
| Serving | `Rel_Serving_Up(a,b)` | a 가 b 에 제공 (b 가 a 에 의존) | 모듈 → 액터·프로세스 · **모듈 간 의존(§6)** |
| Access | `Rel_Access(a,b)` | 데이터 읽기·쓰기 | 쓰지 않음 (쓰기 소유는 §3 표로) |
| Composition | `Rel_Composition(a,b)` | 구성 | 프로세스 → 그 안의 게이트 |
| Triggering | `Rel_Triggering(a,b)` | 순서 유발 | P0·P1 → P2 → P3 → P4 |
| Association | `Rel_Association(a,b)` | 느슨한 연관 | 게이트 ↔ 판정 모듈 |
| Flow | `Rel_Flow(a,b)` | 산출물 흐름 | M12 → 수료증 발급 시스템 (H5 반출) |
| Specialization | `Rel_Specialization_Up(a,b)` | 구체화 | 쓰지 않음 |

요소 라벨은 `"M08 클론 샌드박스 실습 (RU)"` 처럼 **모듈 ID 와 아키타입 코드**를 함께 적는다. `Rel_Serving_Up(a,b)` 의 화살표는 제공자에서 소비자로 향하므로, 의존 도면에서는 **말단(아무도 부르지 않는 모듈)이 아래**에 놓인다.

---

## §2 모듈화 원칙

### 2-1 세 가지 기준

| 기준 | 내용 | 적용 결과 |
|---|---|---|
| **1. 데이터 소유** | 한 테이블의 쓰기 권한은 한 모듈만 가진다 | SD_03 테이블 43개를 13개 모듈에 배타 배정(§3). SD_03 이 "각 서비스"로 적은 `gate_event`·`work_request` 는 M13 하나로 모았다(§9-2) |
| **2. 유스케이스 정합** | 한 UC 는 한 모듈이 주도한다 | UC1~UC6 주도 모듈 각 1개(§3-2). UC6 처럼 시점이 둘인 UC 는 주도 1 + 보조로 푼다 |
| **3. 게이트 경계** | 게이트를 사이에 둔 두 행위는 다른 모듈이다 | 10건 중 9건 충족. G2 1건은 기준 1·순환 금지와 충돌해 예외(§9-1) |

**기준 적용으로 가른 곳과 합친 곳**

| 판단 | 근거 기준 | 내용 |
|---|---|---|
| P0 을 셋(M02·M03·M04)으로 가름 | 3 | G0·G1 이 "변환"과 "탑재" 사이에 선다. 판정 기록(`residual_check`·`infosec_review`)을 따로 모아 VA 모듈로 둔다 |
| P3 를 셋(M08·M09·M10)으로 가름 | 3 · 2 | G4 가 입력(M08)과 피드백(M09) 사이, G6 이 Rubric 등록(M06)과 채점(M10) 사이에 선다. UC3·UC4·UC5 가 각자 주도 모듈을 갖는다 |
| P4 를 둘(M11·M12)로 가름 | 3 | G8 이 판정과 발급 사이에 선다 |
| UC6 을 M07(편성)·M11(판정)로 가름 | 1 · 3 | SD_01 §1-3 이 UC6 을 P2·P4 로 나눴고, 두 쪽이 쓰는 테이블 묶음(영역 C · F)이 겹치지 않는다 |
| 시나리오 판 관리와 판 내용 저작을 **합침**(M06) | 1 · 순환 금지 | 판 상태(`scenario_version.status`)를 바꾸려면 판 내용(단계·조문 연결)을 읽어야 하고(`trg_version_bu`), 판 내용을 바꾸려면 판 상태를 읽어야 한다(`trg_step_bu`·`trg_link_bi/bd`). 둘을 가르면 서로를 읽는 순환이 생긴다 — "두 모듈이 서로의 데이터를 필요로 하면 사실 하나의 모듈"이다 |

**게이트 경계 판정표**

| 게이트 | 앞 행위 (모듈) | 판정 모듈 | 뒤 행위 (모듈) | 경계 |
|:--:|---|:--:|---|:--:|
| G0 잔존 민감정보 | 변환 0.2 (M02) | M03 | 탑재 0.4 (M04) | 다름 |
| G1 보안성 검토 미통과 | 보안성 검토 결과 기록 0.4 (M03) | M03 | 탑재 0.4 (M04) | 다름 |
| G2 조문 미연결 | 트리·조문 연결 저작 1.3~1.5 (M06) | M06 | 게시 1.6 (M06) | **같음 — 예외 §9-1** |
| G3 SSO 인증 실패 | SSO 인증 3.1 (M01 · 외부 SSO) | M01 | 실습 진입 3.2 (M08) | 다름 |
| G4 유효성 위반 | 입력·검증 3.3 (M08) | M08 | 피드백 생성 3.5 (M09, `trg_feedback_bi`) | 다름 |
| G5 인용 조문 불일치 | LLM 분석 3.6 (M09) | M09 | 교정 반영 후 진행 3.8 (M08 · S4 화면) | 다름 (출력 차단형) |
| G6 Rubric 미등록 | Rubric 등록 1.5 (M06) | M10 | 채점 3.10 (M10) | 다름 |
| G7 서술 보조 평가 실패 | 서술 보조 평가 3.11 (M10) | M10 | 집계·수료 판정 4.1~4.2 (M11) | 다름 (출력 차단형) |
| G8 수료 기준 미충족 | 수료 판정 4.2 (M11) | M11 | 발급 4.3 (M12) | 다름 |
| G9 발급 연동 실패 | 발급 요청 4.3 (M12) | M12 | 발급 처리 (외부 수료증 발급 시스템) | 다름 (시스템 경계) |

G5·G7 은 SD_01 §9 가 "흐름은 이어지되 특정 출력만 막는" 게이트로 분류한 것이다. 이 둘의 뒤 행위는 차단된 출력을 **소비하는 쪽**(S4 진행 · 수료 집계)으로 잡았다 [추론].

### 2-2 아키타입 9종

기본 9종을 가감 없이 썼다. 과정 편성(M07)은 9종에 꼭 맞는 성격이 없으나 "게시 판을 과정에 고정(pin)하고 배정 기준을 다른 모듈에 제공한다"는 점에서 RF 로 흡수했다 — 편성 전용 코드를 새로 만들면 아키타입 1종에 모듈 1개가 되어 분류의 의미가 없다 [추론].

| 코드 | 아키타입 | 하는 일 | 전형적 인터페이스 | 배정 모듈 |
|---|---|---|---|---|
| **IN** | 수집 | 외부 입력을 시스템 안으로 들인다 | `POST /{res}` · `POST /{res}/import` | M01 · M02 |
| **VA** | 검증 | 누락·형식·규칙을 판정한다 | `POST /{res}/validate` · `GET /{res}/findings` | M03 |
| **RF** | 참조 | 기준 데이터를 조회·판본 고정한다 | `GET /{res}` · `POST /{res}/pin` | M05 · M07 |
| **GE** | 생성 | 산출물 초안을 만든다 | `POST /{res}/compose` · `GET /{res}/{id}` | M06 · M09 |
| **RV** | 검토 | 두 대상을 비교하고 차이를 남긴다 | `POST /{res}/compare` | M10 |
| **AP** | 승인 | 단계 승인과 게이트를 판정·해제한다 | `POST /{res}/approve` · `POST /gates/{code}/clear` | M04 · M11 |
| **EX** | 반출 | 외부로 내보내고 감사 기록을 남긴다 | `POST /{res}/export` · `POST /{res}/dispatch` | M12 |
| **EV** | 근거 | 근거를 부착하고 역추적을 제공한다 | `POST /evidence` · `GET /trace/{type}/{id}` | M13 |
| **RU** | 실행 | 작업을 돌리고 재현 가능하게 기록한다 | `POST /runs` · `GET /runs/{id}` | M08 |

### 2-3 아키타입 분포와 해석

| 코드 | IN | VA | RF | GE | RV | AP | EX | EV | RU | 계 |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| 모듈 수 | 2 | 1 | 2 | 2 | 1 | 2 | 1 | 1 | 1 | 13 |

1. **편중이 없다.** 9종이 모두 1~2개씩이다. 이 시스템은 "준비(수집·생성) → 실행 → 비교 → 승인 → 반출"이 한 줄로 이어진 파이프라인이고, 게이트 10개가 그 줄을 잘게 끊어 놓았기 때문에 성격이 다른 단계가 각각 모듈로 떨어졌다.
2. **GE 2개는 생성 주체가 다르다.** M06 은 사람(현업 전문가)이 만들고, M09 는 LLM 이 만든다. 같은 GE 모양(`compose`)이지만 M09 만 G5 환각 차단을 안에 품는다.
3. **VA 가 1개뿐인 것은 판정이 사라졌다는 뜻이 아니다.** G2·G4·G5·G6·G7 판정은 SD_03 이 대상 테이블 옆의 뷰·트리거 한 곳에 두었으므로(SD_03 D5) 그 테이블을 소유한 모듈 안에 있다. P0 만 점검 엔진이 독립 주체로 판정 기록(`residual_check`)을 남기므로 VA 모듈이 따로 섰다.
4. **AP 2개는 시스템 밖으로 나가는 두 인계물 앞에 선다** — 탑재(H1 → 샌드박스·LLM)와 수료(H5 → 수료증 발급 시스템). 둘 다 보안·공정성 리스크가 가장 큰 지점이다(Intent [핵심 이네이블러] 3 · Intent [핵심 장벽] 2).

---

## §3 모듈 목록

| ID | 모듈 | 아키타입 | 주도 UC | 프로세스 | 쓰기 소유 테이블 |
|:--:|---|:--:|:--:|---|---|
| M01 | 사용자·인증 | IN | — (UC3 보조) | P3 3.1 · 전 프로세스 진입(BR-OB-08) | `app_user` · `user_role` · `auth_attempt` |
| M02 | 데이터 반입·변환 | IN | UC2 | P0 0.1 · 0.1A · 0.2 | `intake_batch` · `intake_source` · `intake_field` · `transform_run` · `masked_value` |
| M03 | 탑재 전 검증 | VA | — (UC2 보조) | P0 0.3 · 0.4(검토 결과 기록) | `residual_check` · `infosec_review` |
| M04 | 탑재 승인 | AP | — (UC2 보조) | P0 0.4 | `loaded_dataset` |
| M05 | SOP·기준 데이터 | RF | — (UC1·3·4·5 보조) | P1 1.4 · P3 3.3 · 3.6 · 3.11 | `sop_document` · `sop_clause` · `clone_error_message` |
| M06 | 시나리오 저작·게시 | GE | UC1 | P1 1.1~1.6 | `scenario` · `scenario_version` · `task_candidate` · `version_task` · `scenario_mission` · `scenario_step` · `step_choice` · `step_clause_link` · `exception_case` |
| M07 | 과정 편성·배정 | RF | — (UC6 보조) | P2 2.1 · 2.2 | `curriculum` · `curriculum_item` · `training_session` · `session_assignment` |
| M08 | 클론 샌드박스 실습 | RU | UC3 | P3 3.1~3.5 · 3.14 | `practice_run` · `step_attempt` · `step_input_value` · `validation_error` · `sandbox_error` |
| M09 | 디지털 사수 피드백 | GE | UC4 | P3 3.5~3.8 | `feedback_turn` · `feedback_citation` |
| M10 | 미션 채점 | RV | UC5 | P3 3.9~3.13 | `mission_grading` · `grading_line` · `appeal` |
| M11 | 수료 판정 | AP | UC6 | P4 4.1 · 4.2 | `completion_judgment` · `judgment_unmet_item` |
| M12 | 수료증 발급 | EX | — (UC6 보조) | P4 4.3 | `certificate_issue` |
| M13 | 게이트·근거 추적 | EV | — (전 UC 보조) | 전 프로세스 (G0~G9 기록) | `gate_def` · `gate_event` · `work_request` |

배정 합계: 3 + 5 + 2 + 1 + 3 + 9 + 4 + 5 + 2 + 3 + 2 + 1 + 3 = **43** (SD_03 테이블 43 전수, 미배정 0).

**한 테이블에 쓰기 주체가 둘로 적힌 곳** (SD_03 §5-2~§11-2) — 모두 같은 모듈 안의 두 행위자라 기준 1과 충돌하지 않는다: `intake_field`(엔진 식별 · IT 처리 방식 선택 → M02), `mission_grading`(채점 서비스 · 신입사원 확인 → M10), `feedback_turn`(엔진 · 신입사원 질문 → M09), `certificate_issue`(HR · 발급 시스템 회신 → M12).

### 3-1 읽기 전용 기준 데이터와 읽는 쪽

| 기준 데이터 | 관리 모듈 | 읽는 모듈 | 용도 |
|---|---|---|---|
| `sop_document` · `sop_clause` | M05 | M06 (조문 검색·연결 1.4) · M09 (E1 조문 원문 대체 · G5 대조) · M10 (근거 조문 3.11) · M08 (S4 조문 칩) | BR-OB-03 |
| `clone_error_message` | M05 | M08 (G4 오류 원문, BR-OB-04) | 적재 주체 미정 — §9-5 |
| `gate_def` | M13 | 화면 C2·C4 (표준 문구) | 다른 모듈은 게이트 코드만 넘긴다 |
| `task_candidate` | M06 | M06 자신 (S2 후보 업무) | 다른 모듈은 읽지 않음 — §9-7 |

### 3-2 UC 주도 모듈

| UC | 주도 | 보조 | 판단 |
|:--:|:--:|---|---|
| UC1 직무별분기형시나리오설계 | M06 | M05 · M13 | 기본흐름 1~6 이 모두 M06 테이블에 쓴다 |
| UC2 민감데이터마스킹탑재 | M02 | M03 · M04 · M13 | 반입·변환(1~2)이 UC 의 몸통, 점검(3)·탑재(4)는 게이트 뒤 보조 |
| UC3 클론샌드박스모의실습 | M08 | M01 · M04 · M05 · M06 · M07 · M13 | «include» UC4·UC5 는 화면(S4·S5)이 M09·M10 을 순서대로 부르는 것으로 실현 — M08 이 직접 부르면 순환(§6-1) |
| UC4 디지털사수교정피드백 | M09 | M05 · M06 · M08 · M13 | |
| UC5 미션채점결과확인 | M10 | M05 · M06 · M08 · M13 | |
| UC6 교육성과관리및수료처리 | M11 | M07 · M12 · M08 · M10 · M01 · M13 | UC6 의 성과·수료(기본흐름 3~5)를 주도로 보고, 편성(1~2)은 M07 보조로 둔다 — §9-12 |

### 3-3 뷰·트리거의 소속

DDL 의 뷰 14 · 트리거 12 도 소유 모듈을 정한다. 뷰가 남의 테이블을 읽으면 그것도 의존으로 센다(§6-1).

| 뷰 | 소속 | 읽는 남의 테이블 | 비고 |
|---|:--:|---|---|
| `v_user_public` | M01 | — | M07 · M08 · M11 · 화면이 이름·계정 마스킹 조회 |
| `v_intake_status` · `v_loaded_value` | M04 | M02 · M03 | S1 탑재 상태 · H1 노출 단일 지점 |
| `v_current_version` · `v_version_display` · `v_step_authoring` · `v_mission_rubric` | M06 | — | M07 · M08 · M10 이 읽음 |
| `v_curriculum_validity` | M07 | M06 (`v_version_display`) | H3 무효 판정 |
| `v_feedback_display` | M09 | M08 (`step_attempt`) · M06 (`step_clause_link`) | G5 판정 단일 지점 |
| `v_grading_status` | M10 | M06 (`v_mission_rubric`) | G6·G7 상태 |
| `v_latest_judgment` | M11 | — | M12 가 읽음 (`trg_issue_bi`) |
| `v_assignment_kpi` | M11 | M07 · M08 · M10 · **M12 (`certificate_issue`)** | `issue_status` 열이 역방향 — §9-4 |
| `v_gate_judgment` · `v_gate_event_orphan` | 소유 모듈 없음 | 10개 대상 테이블 전부 | 합성 조회·운영 점검 — §9-3 |

트리거 12개는 모두 소유 모듈 테이블에 걸리고, 남의 테이블을 읽는 방향이 애플리케이션 의존 방향과 같다: `trg_loaded_dataset_bi`(M04 → M02·M03) · `trg_version_bu`·`trg_step_bu/bd`·`trg_link_bi/bd`(M06 내부) · `trg_run_bi`·`trg_attempt_bi`(M08 → M06) · `trg_feedback_bi`(M09 → M08) · `trg_grading_bi`·`trg_grading_line_bi`(M10 → M06·M08) · `trg_issue_bi`(M12 → M11).

---

## §4 전체 아키텍처

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "비즈니스 계층" {
  Business_Actor(ba_it, "IT / 전산 시스템 관리 부서")
  Business_Actor(ba_ex, "현업 부서장 및 실무 전문가")
  Business_Actor(ba_nw, "신입사원")
  Business_Actor(ba_hr, "인사팀(HR) 및 교육 담당자")
}
package "애플리케이션 계층" {
  package "P0 비식별 탑재" {
    Application_Component(m02, "M02 데이터 반입·변환 (IN)")
    Application_Component(m03, "M03 탑재 전 검증 (VA)")
    Application_Component(m04, "M04 탑재 승인 (AP)")
  }
  package "P1 저작" {
    Application_Component(m06, "M06 시나리오 저작·게시 (GE)")
  }
  package "P3 실습" {
    Application_Component(m08, "M08 클론 샌드박스 실습 (RU)")
    Application_Component(m09, "M09 디지털 사수 피드백 (GE)")
    Application_Component(m10, "M10 미션 채점 (RV)")
  }
  package "P2·P4 교육 관리" {
    Application_Component(m07, "M07 과정 편성·배정 (RF)")
    Application_Component(m11, "M11 수료 판정 (AP)")
    Application_Component(m12, "M12 수료증 발급 (EX)")
  }
  package "공통" {
    Application_Component(m01, "M01 사용자·인증 (IN)")
    Application_Component(m05, "M05 SOP·기준 데이터 (RF)")
    Application_Component(m13, "M13 게이트·근거 추적 (EV)")
  }
  package "외부 시스템" {
    Application_Component(x_sso, "사내 인증 시스템(SSO)")
    Application_Component(x_llm, "LLM 평가 엔진 (공급원 미정)")
    Application_Component(x_crt, "수료증 발급 시스템")
  }
}
package "기술 계층" {
  Technology_Node(tn1, "MariaDB 12.0.2 (DDL 검증 환경)")
  Technology_Service(ts1, "ddbm 스키마 (테이블 43 · 뷰 14 · 트리거 12)")
  Technology_Artifact(ta1, "ddbm_ddl.sql")
}

Rel_Serving_Up(m02, ba_it)
Rel_Serving_Up(m06, ba_ex)
Rel_Serving_Up(m08, ba_nw)
Rel_Serving_Up(m09, ba_nw)
Rel_Serving_Up(m10, ba_nw)
Rel_Serving_Up(m07, ba_hr)
Rel_Serving_Up(m11, ba_hr)
Rel_Serving_Up(m12, ba_hr)
Rel_Serving_Up(x_sso, m01)
Rel_Serving_Up(x_llm, m09)
Rel_Serving_Up(x_llm, m10)
Rel_Flow(m12, x_crt)
Rel_Assignment(tn1, ts1)
Rel_Realization_Up(ta1, ts1)
Rel_Serving_Up(ts1, m01)
Rel_Serving_Up(ts1, m05)
Rel_Serving_Up(ts1, m13)

note bottom of ts1
  스키마는 13개 모듈 전부에 제공된다.
  선은 공통 모듈 3개에만 그렸다.
  각 모듈은 자기 소유 테이블에만 쓴다.
end note
@enduml

**읽는 법** — 위에서 아래로 "누가 쓰는가 → 무엇이 해 주는가 → 어디서 도는가"다. 비즈니스 계층의 네 액터는 UC_00 §4 Primary 액터이고, 각 액터로 올라가는 선은 그 액터가 직접 조작하는 주도 모듈이다(IT ← M02, 전문가 ← M06, 신입사원 ← M08·M09·M10, HR ← M07·M11·M12). 애플리케이션 계층은 프로세스 덩어리별로 묶었고, 어느 프로세스에도 속하지 않고 모두가 쓰는 세 모듈을 "공통"으로 뺐다(§7). 외부 시스템 셋은 UC_00 §4 Secondary 액터 그대로이며, LLM 은 공급원이 정해지지 않아 요소 하나로만 둔다. 기술 계층에는 상류가 확인한 것 — DDL 을 검증한 DBMS 와 스키마, DDL 파일 — 만 그렸다. 애플리케이션 서버·배포 노드는 상류에 없어서 그리지 않았다(§9-10).

---

## §5 프로세스 대 모듈 배치

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "비즈니스 계층" {
  package "프로세스" {
    Business_Process(p0, "P0 학습 데이터 비식별 탑재")
    Business_Process(p1, "P1 시나리오·채점기준 저작·게시")
    Business_Process(p2, "P2 온보딩 과정 편성·배정")
    Business_Process(p3, "P3 모의 실습·교정 피드백·채점")
    Business_Process(p4, "P4 성과 집계·수료 처리")
  }
  package "게이트" {
    Business_Event(g01, "G0·G1 탑재 차단")
    Business_Event(g2, "G2 게시 차단")
    Business_Event(g3, "G3 실습 진입 거부")
    Business_Event(g4, "G4 제출 차단")
    Business_Event(g5, "G5 AI 응답 표시 차단")
    Business_Event(g67, "G6·G7 채점 중단·서술 보류")
    Business_Event(g8, "G8 발급 진행 차단")
    Business_Event(g9, "G9 발급 실패")
  }
}
package "애플리케이션 계층" {
  Application_Component(m02, "M02 데이터 반입·변환 (IN)")
  Application_Component(m03, "M03 탑재 전 검증 (VA)")
  Application_Component(m04, "M04 탑재 승인 (AP)")
  Application_Component(m06, "M06 시나리오 저작·게시 (GE)")
  Application_Component(m07, "M07 과정 편성·배정 (RF)")
  Application_Component(m01, "M01 사용자·인증 (IN)")
  Application_Component(m08, "M08 클론 샌드박스 실습 (RU)")
  Application_Component(m09, "M09 디지털 사수 피드백 (GE)")
  Application_Component(m10, "M10 미션 채점 (RV)")
  Application_Component(m11, "M11 수료 판정 (AP)")
  Application_Component(m12, "M12 수료증 발급 (EX)")
}

Rel_Triggering(p0, p2)
Rel_Triggering(p1, p2)
Rel_Triggering(p2, p3)
Rel_Triggering(p3, p4)
Rel_Composition(p0, g01)
Rel_Composition(p1, g2)
Rel_Composition(p3, g3)
Rel_Composition(p3, g4)
Rel_Composition(p3, g5)
Rel_Composition(p3, g67)
Rel_Composition(p4, g8)
Rel_Composition(p4, g9)
Rel_Serving_Up(m02, p0)
Rel_Serving_Up(m03, p0)
Rel_Serving_Up(m04, p0)
Rel_Serving_Up(m06, p1)
Rel_Serving_Up(m07, p2)
Rel_Serving_Up(m01, p3)
Rel_Serving_Up(m08, p3)
Rel_Serving_Up(m09, p3)
Rel_Serving_Up(m10, p3)
Rel_Serving_Up(m11, p4)
Rel_Serving_Up(m12, p4)
Rel_Association(m03, g01)
Rel_Association(m06, g2)
Rel_Association(m01, g3)
Rel_Association(m08, g4)
Rel_Association(m09, g5)
Rel_Association(m10, g67)
Rel_Association(m11, g8)
Rel_Association(m12, g9)
@enduml

**읽는 법** — 맨 위 프로세스 줄은 SD_01 L0 지도 그대로다(P0·P1 병렬 → P2 → P3 → P4, Triggering). 프로세스에서 내려오는 Composition 선은 그 프로세스 안에 있는 게이트이고, 게이트에서 모듈로 이어진 Association 선은 **그 게이트를 판정하는 모듈**이다. 모듈에서 프로세스로 올라가는 Serving 선은 그 프로세스 단계를 담당하는 모듈이다. 한 프로세스에 여러 모듈이 붙은 곳(P0 셋, P3 넷, P4 둘)은 그 사이에 게이트가 있어서 갈린 곳이다 — 어느 게이트가 어느 두 모듈 사이에 서는지는 §2-1 게이트 경계 판정표가 답한다. P2 에는 게이트가 없어 모듈 하나(M07)로 끝난다. 모든 프로세스가 쓰는 M05·M13 은 선이 모든 곳으로 퍼지므로 이 도면에서 빼고 §7 에 그렸다.

---

## §6 모듈 간 의존

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "애플리케이션 계층 - 팀 모듈" {
  package "종단 소비" {
    Application_Component(m12, "M12 수료증 발급 (EX)")
    Application_Component(m11, "M11 수료 판정 (AP)")
  }
  package "실습" {
    Application_Component(m10, "M10 미션 채점 (RV)")
    Application_Component(m09, "M09 디지털 사수 피드백 (GE)")
    Application_Component(m08, "M08 클론 샌드박스 실습 (RU)")
  }
  package "편성" {
    Application_Component(m07, "M07 과정 편성·배정 (RF)")
  }
  package "콘텐츠 준비" {
    Application_Component(m06, "M06 시나리오 저작·게시 (GE)")
    Application_Component(m04, "M04 탑재 승인 (AP)")
    Application_Component(m03, "M03 탑재 전 검증 (VA)")
    Application_Component(m02, "M02 데이터 반입·변환 (IN)")
  }
}
package "외부 시스템" {
  Application_Component(x_llm, "LLM 평가 엔진 (공급원 미정)")
  Application_Component(x_crt, "수료증 발급 시스템")
}

Rel_Serving_Up(m02, m03)
Rel_Serving_Up(m02, m04)
Rel_Serving_Up(m03, m04)
Rel_Serving_Up(m04, m08)
Rel_Serving_Up(m06, m07)
Rel_Serving_Up(m06, m08)
Rel_Serving_Up(m06, m09)
Rel_Serving_Up(m06, m10)
Rel_Serving_Up(m07, m08)
Rel_Serving_Up(m07, m11)
Rel_Serving_Up(m08, m09)
Rel_Serving_Up(m08, m10)
Rel_Serving_Up(m08, m11)
Rel_Serving_Up(m10, m11)
Rel_Serving_Up(m11, m12)
Rel_Serving_Up(x_llm, m09)
Rel_Serving_Up(x_llm, m10)
Rel_Flow(m12, x_crt)

note right of m08
  M08 은 M09·M10 을 호출하지 않는다.
  UC3 include UC4·UC5 는
  S4·S5 화면이 순서대로 부른다.
end note
@enduml

**읽는 법** — 화살표는 제공자에서 소비자로 향한다(`Rel_Serving_Up`). 즉 화살표 머리 쪽 모듈이 꼬리 쪽 모듈을 호출하거나 그 데이터를 읽는다. 아래에서 위로 갈수록 소비자이고, 모든 화살표가 위를 향한다는 것이 곧 순환이 없다는 뜻이다. 공통 모듈(M01·M05·M13)로 가는 의존 15건은 이 도면에서 빼고 §7 에 그렸다. 핵심 결정은 M08 의 메모다 — 실습 모듈이 피드백·채점을 직접 부르면, 피드백·채점이 실습의 제출 기록(`step_attempt`·`practice_run`)을 읽어야 하므로 M08 ↔ M09, M08 ↔ M10 순환이 생긴다. 그래서 UC3 의 «include» 는 화면이 M08 제출 → M09 피드백 → M10 채점 순으로 부르는 것으로 실현한다 [추론].

### 6-1 의존 규칙 점검

**의존 전수** (소비 모듈 → 제공 모듈, 30건)

| 소비 | 제공 | 근거 (호출·조회 대상) |
|:--:|---|---|
| M01 | M13 | G3 발생·해제 기록 |
| M02 | — | 말단 (외부 원천 데이터만 받음) |
| M03 | M02 · M13 | 변환 회차·원천(`transform_run`·`intake_source`) · G0·G1 기록 |
| M04 | M02 · M03 | `trg_loaded_dataset_bi`·`v_loaded_value` 가 회차·변환 값·점검·검토 결과를 읽음 |
| M05 | — | 말단 |
| M06 | M05 · M13 | 조문 검색(1.4) · G2 기록 |
| M07 | M06 · M01 | `v_version_display`(게시 판) · `v_user_public`(신입사원) |
| M08 | M01 · M04 · M05 · M06 · M07 · M13 | 인증 세션(G3) · `v_loaded_value` · 오류 원문 · `v_current_version`·단계·선택지 · 배정 · G4 기록 |
| M09 | M08 · M06 · M05 · M13 | 제출 시도·입력값(`trg_feedback_bi` G4) · 조문 연결·모범 답안 · 조문 원문 · G5 기록 |
| M10 | M08 · M06 · M05 · M13 | 실습·제출 기록 · Rubric·`v_mission_rubric` · 근거 조문 · G6·G7 기록 |
| M11 | M10 · M08 · M07 · M01 · M13 | `v_grading_status` · 종료 실습 · 배정·커리큘럼 · 마스킹 이름 · G8 기록 |
| M12 | M11 · M13 | `v_latest_judgment`(`trg_issue_bi`) · G9 기록 |
| M13 | — | **말단** |

**점검 결과**

| 순환 의존 | 말단 모듈 | 최다 피의존 모듈 | 데이터 소유 중복 |
|---|---|---|---|
| **0건.** 위상 순서 M13 · M02 · M05 → M01 → M03 → M04 → M06 → M07 → M08 → M09 → M10 → M11 → M12 로 모든 간선이 앞으로만 향한다. 트리거 12개의 교차 조회도 같은 방향(§3-3). DB 뷰 수준 역방향 1건(`v_assignment_kpi.issue_status`, M11 → M12)은 §9-4 에서 고친다 | M02 · M05 · **M13** — 모두가 쓰는 M13 이 아무도 부르지 않는다 | **M13** (피의존 8: M01·M03·M06·M08·M09·M10·M11·M12) · 다음 M06·M08·M05 (각 4·3·4) | **0건.** 43 테이블 각 1 모듈. SD_03 이 "각 서비스"로 적은 `gate_event` 는 M13 단일 쓰기로 정정(§9-2) |

**순환을 피하려고 고정한 규칙 셋**

1. **M13 은 아무것도 읽지 않는다.** 게이트 판정은 대상 테이블 소유 모듈이 하고, M13 은 넘겨받은 (게이트 코드, 대상 유형, 대상 ID, 사유)만 기록한다. 사용자 ID 도 인증 세션에서 받은 값을 그대로 쓰고 M01 을 조회하지 않는다 — 그래야 M01 → M13(G3 기록)과 순환하지 않는다.
2. **실습 모듈(M08)은 피드백·채점을 부르지 않는다** (§6 읽는 법).
3. **판 관리와 판 내용은 한 모듈(M06)이다** (§2-1).

---

## §7 공통모듈 연계

공통모듈 설계서가 입력으로 주어지지 않았다. 이 절은 시스템 안에서 **세 개 이상의 팀 모듈이 공통으로 참조하는 모듈**(M01·M05·M13)을 공통 기능으로 보고 그렸다.

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "애플리케이션 계층 - 팀 모듈" {
  Application_Component(m03, "M03 탑재 전 검증 (VA)")
  Application_Component(m06, "M06 시나리오 저작·게시 (GE)")
  Application_Component(m07, "M07 과정 편성·배정 (RF)")
  Application_Component(m08, "M08 클론 샌드박스 실습 (RU)")
  Application_Component(m09, "M09 디지털 사수 피드백 (GE)")
  Application_Component(m10, "M10 미션 채점 (RV)")
  Application_Component(m11, "M11 수료 판정 (AP)")
  Application_Component(m12, "M12 수료증 발급 (EX)")
}
package "애플리케이션 계층 - 공통 기능" {
  Application_Service(s_auth, "인증 세션·마스킹 사용자 조회")
  Application_Service(s_ref, "SOP 조문·오류 원문 조회")
  Application_Service(s_gate, "게이트 발생·해제·요청 기록")
  Application_Component(m01, "M01 사용자·인증 (IN)")
  Application_Component(m05, "M05 SOP·기준 데이터 (RF)")
  Application_Component(m13, "M13 게이트·근거 추적 (EV)")
}
package "외부 시스템" {
  Application_Component(x_sso, "사내 인증 시스템(SSO)")
}

Rel_Realization_Up(m01, s_auth)
Rel_Realization_Up(m05, s_ref)
Rel_Realization_Up(m13, s_gate)
Rel_Serving_Up(x_sso, m01)
Rel_Serving_Up(s_gate, m01)
Rel_Serving_Up(s_auth, m07)
Rel_Serving_Up(s_auth, m08)
Rel_Serving_Up(s_auth, m11)
Rel_Serving_Up(s_ref, m06)
Rel_Serving_Up(s_ref, m08)
Rel_Serving_Up(s_ref, m09)
Rel_Serving_Up(s_ref, m10)
Rel_Serving_Up(s_gate, m03)
Rel_Serving_Up(s_gate, m06)
Rel_Serving_Up(s_gate, m08)
Rel_Serving_Up(s_gate, m09)
Rel_Serving_Up(s_gate, m10)
Rel_Serving_Up(s_gate, m11)
Rel_Serving_Up(s_gate, m12)

note bottom of m13
  M13 은 아무 모듈도 호출하지 않는 말단이다.
  사용자 ID 는 인증 세션에서 받은 값을
  그대로 기록하고 M01 을 조회하지 않는다.
end note
@enduml

**읽는 법** — 공통 모듈 셋이 각각 공통 기능(Application_Service) 하나씩을 실현하고(Realization), 팀 모듈은 모듈이 아니라 **그 기능에** 의존한다(Serving). 게이트 기록 기능은 게이트를 판정하는 팀 모듈 7개와 M01 이 쓰고, M04·M07 은 판정하는 게이트가 없어 연결이 없다. M01 은 공통 모듈이면서 게이트 기록의 소비자다(G3) — 이 한 방향만 허용된다. M02 는 공통 기능을 하나도 쓰지 않는다.

**참조 규칙**

| # | 규칙 | 이유 |
|:--:|---|---|
| R1 | 팀 모듈은 공통 모듈의 **테이블에 쓰지 않는다.** 게이트 이벤트·요청은 M13 인터페이스로만 남긴다 | 기준 1. `gate_event.open_flag` UNIQUE 와 G7 벽(`chk_ge_g7_wall`)을 한 곳에서 지키려면 쓰는 쪽이 하나여야 한다 |
| R2 | 게이트 **판정은 대상 테이블 소유 모듈**이, **기록은 M13** 이 한다. 판정식을 M13 에 다시 쓰지 않는다 | SD_03 D5 "게이트 판정은 한 곳에서만" · §13 기록 규칙 |
| R3 | 사용자 이름·계정은 `v_user_public`(마스킹)으로만 받는다. `app_user` 원표를 읽지 않는다 | SD_03 §16 [추론] |
| R4 | 조문 원문·오류 원문은 M05 에서 읽기만 한다. 판(版) 고정은 조문을 쓰는 쪽(M06 `step_clause_link`)이 한다 | SOP 판 관리 미정 — §9-6 |
| R5 | 공통 모듈은 팀 모듈을 부르지 않는다 (M01 → M13 만 예외적으로 공통 간 호출) | 말단 유지 — §6-1 |

---

## §8 제공 인터페이스 — API 도출 근거

아키타입이 같으면 모양이 같다. 경로는 자원 수준까지만 적고, 세부 엔드포인트·요청 본문·게이트웨이 배치는 API 문서로 넘긴다.

| 모듈 | 아키타입 | 제공 인터페이스 (모양) | 주 소비자 |
|:--:|:--:|---|---|
| M01 | IN | `POST /auth-attempts` (SSO 회신 수집) · `GET /users/{id}` (마스킹 공개 정보) | 전 화면 · M07 · M08 · M11 |
| M02 | IN | `POST /intake-batches` · `POST /intake-batches/{id}/import` · `GET /transform-runs/{id}` | 화면 S1 · M03 · M04 |
| M03 | VA | `POST /transform-runs/{id}/validate` (G0) · `GET /intake-batches/{id}/findings` (점검·보안성 검토 결과, G1) | 화면 S1 · M04 |
| M04 | AP | `POST /intake-batches/{id}/approve` (탑재 = H1) · `GET /loaded-datasets/{id}` (`v_loaded_value`) | 화면 S1 · M08 |
| M05 | RF | `GET /sop-clauses` · `GET /sop-clauses/{id}` · `GET /clone-error-messages` | M06 · M08 · M09 · M10 |
| M06 | GE | `POST /scenario-versions/{id}/compose` (트리·조문·Rubric) · `GET /scenario-versions/{id}` · `GET /scenario-versions/{id}/findings` (G2) · `POST /scenario-versions/{id}/approve` (게시 = H2) | 화면 S2 · M07 · M08 · M09 · M10 |
| M07 | RF | `GET /curricula/{id}` · `POST /curricula/{id}/pin` (판 고정) · `POST /training-sessions/{id}/assignments` (H3) | 화면 S3 · M08 · M11 |
| M08 | RU | `POST /runs` (실습 시작, 판·데이터셋 고정) · `GET /runs/{id}` · `POST /runs/{id}/attempts` (G4) | 화면 S4 · M09 · M10 · M11 |
| M09 | GE | `POST /feedback/compose` · `GET /feedback/{id}` (G5 판정 반영 표시본) | 화면 S4 |
| M10 | RV | `POST /mission-gradings/compare` (G6·G7) · `GET /mission-gradings/{id}` · `POST /mission-gradings/{id}/appeal` | 화면 S5 · M11 |
| M11 | AP | `GET /assignments/{id}/kpi` · `POST /assignments/{id}/approve` (수료 판정, G8) | 화면 S6 · M12 |
| M12 | EX | `POST /certificates/dispatch` (발급 요청·재시도, G9 = H5) | 화면 S6 · 수료증 발급 시스템 |
| M13 | EV | `POST /evidence` (게이트 발생) · `POST /gates/{code}/clear` · `POST /evidence/{id}/requests` (C2 B형 요청) · `GET /trace/{type}/{id}` (SD_03 §12 역추적) | M01 · M03 · M06 · M08 · M09 · M10 · M11 · M12 · 화면 C2·S0 |

- **AP 의 `/gates/{code}/clear` 는 M13 이 노출한다.** 표준 모양은 AP 에 두지만, `gate_event` 쓰기 소유를 M13 하나로 두기 위해(기준 1) AP·VA 등 판정 모듈이 이 경로를 **호출**하는 쪽이 된다.
- **M06 의 `findings` 는 VA 모양이다.** G2 판정이 M06 안에 있기 때문이며(§2-1 예외), 게시(`approve`)는 이 결과가 비어 있을 때만 성공한다.
- G7 재평가 · 이의 처리 · 재채점 인터페이스는 **만들지 않았다** — 처리 주체가 없다(§9-13·14).

---

## §9 미해결·확인 필요

| # | 항목 | 현재 처리 | 출처 |
|:--:|---|---|---|
| 1 | **G2 기준 3 예외** — 저작과 게시가 같은 모듈(M06) | 판 상태와 판 내용이 서로를 읽어야 해서(`trg_version_bu` ↔ `trg_step_bu`·`trg_link_bi/bd`) 가르면 순환. 차단되는 산출물 H2 의 소비자(M07·M08)는 다른 모듈이다. 게시 승인 주체를 감수자로 분리하는 요구가 생기면 판 상태를 별도 테이블로 빼는 DDL 변경이 먼저 필요하다 | §2-1 · SD_03 §6-3 |
| 2 | `gate_event`·`work_request` 쓰기 주체 정정 — SD_03 "각 서비스" → M13 단일 | 판정은 소유 모듈, 기록은 M13 호출(R2). SD_03 §11-2 표와 §13 기록 규칙 문구 갱신 필요 | SD_03 §11-2 · §13 |
| 3 | `v_gate_judgment` · `v_gate_event_orphan` 소유 모듈 없음 | 10개 갈래 각각은 대상 소유 모듈이 관리하고 자기 갈래만 읽는다. 합집합은 화면 C1·C2·C4 조회 전용, 고아 점검은 운영 점검으로 둔다. 어느 모듈이 소유하면 그 모듈이 전 모듈에 의존하게 된다 | SD_03 §13 · §15-3 |
| 4 | **`v_assignment_kpi.issue_status` 역방향** (M11 뷰가 M12 `certificate_issue` 를 읽음, M12 는 M11 판정을 읽음) | 이 열을 M12 소유 뷰로 분리하고 S6 화면에서 합성하도록 권고 — DDL 변경이므로 SD_03 에 환류 | SD_03 §2-3 D-13 · DDL `v_assignment_kpi` |
| 5 | `clone_error_message` 적재·갱신 주체 | SD_03 "콘텐츠 적재" — M05 배정은 잠정. BR-OB-09(UI 변경 시 갱신) 수행자 미정. 데이터 자체도 비어 있음 | SD_03 §8-2 · §18-11 |
| 6 | SOP 조문 판 관리 | M05 에 `pin` 인터페이스 없음. 조문 원문이 개정되면 과거 근거 조문이 바뀐다 | SD_03 §18-13 |
| 7 | `task_candidate` 소유 | 직무별 후보 업무라 기준 데이터 성격이지만 쓰는 쪽이 전문가뿐이어서 M06 배정. 직무 간 공유·관리 주체 확인 필요 | SD_03 §6-2 |
| 8 | M07 아키타입 RF 흡수 | 편성은 9종에 정확히 맞지 않음. 다른 대상(팀·도메인)에도 편성 모듈이 나오면 별도 코드 신설을 검토 | §2-2 |
| 9 | `infosec_review` 기록 주체 = IT, 실제 판정은 조직 절차 | M03(VA) 배정. 보안성 검토 수행 주체·시점(탑재 전 매회인가) 미정 | SD_01 §11-9 · SD_03 §18-15 |
| 10 | 기술 계층 공백 | 상류에 있는 것은 DDL 검증 DBMS(MariaDB 12.0.2) · 스키마 · DDL 파일뿐. 운영 DBMS·애플리케이션 서버·배포 노드·웹 클론 호스팅은 그리지 않았다 | SD_03 머리표 · SD_01 §11-15 |
| 11 | LLM 공급원 미정 (OpenAI API / Claude API / On-Premise Llama) | 외부 요소 1개. On-Premise 면 기술 계층 노드가, 외부 API 면 반출 감사(M09·M10)가 늘어난다 | UC_00 §4 · SD_03 §18-17 |
| 12 | UC6 주도 모듈 1개 원칙과 두 시점 | M11 주도 · M07 보조로 둠. 편성(P2)을 별도 UC 로 나누면 M07 이 주도가 된다 | SD_01 §1-3 |
| 13 | G7 해제 주체 없음 | M13 이 해제 기록 자체를 거부(`chk_ge_g7_wall`). M10 에 재평가 인터페이스 없음 | SD_01 §11-1 · SD_03 §18-1 |
| 14 | 이의 제기 처리 주체·G6 "관리자" 신원·재채점 트리거 | M10 에 `appeal` 접수만 있고 처리·재채점 인터페이스 없음. `user_role.admin` 을 쓰는 모듈 없음 | SD_03 §18-2·3 |
| 15 | 공통모듈 설계서 미제공 | §7 을 내부 공통 모듈(M01·M05·M13)로 대체. 조직 공통모듈이 생기면 M01(인증)이 가장 먼저 그쪽으로 옮겨갈 후보 | 입력 표 |
| 16 | 실습 목록 = 배정분인가 게시 전체인가 | `practice_run.assignment_id` NULL 허용 — M08 → M07 의존이 필수인지 선택인지 미정 | SD_03 §18-9 |
| 17 | 변환 엔진의 원본 처리 위치 | 마스킹·합성 엔진을 M02 내부 기능으로 보고, 원본은 이 스키마 밖에서만 다룬다고 전제 | SD_03 §18-14 |

---

## 관련 문서

- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_00_개요_DDBM캔버스.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_01_직무별분기형시나리오설계.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_02_민감데이터마스킹탑재.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_03_클론샌드박스모의실습.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_04_디지털사수교정피드백.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_05_미션채점결과확인.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/UC_06_교육성과관리및수료처리.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/SD_01_프로세스설계서_DDBM캔버스.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/SD_03_데이터베이스설계서_DDBM캔버스.md
- /Users/pioneer14/.ddbm/design-mv240hat-e6e2e6/in/ddbm_ddl.sql
- 공통모듈 설계서 — 제공되지 않음

---

## 부록 자가점검

- [x] SD_03 의 모든 테이블이 어느 모듈에 배정되었다 — 43/43, 미배정 0 (§3)
- [x] 쓰기 소유가 겹치는 테이블 없음 — `gate_event`·`work_request` 는 M13 단일로 정정, 이유 §9-2
- [x] 모든 UC 에 주도 모듈이 하나씩 있다 — UC1 M06 · UC2 M02 · UC3 M08 · UC4 M09 · UC5 M10 · UC6 M11 (§3-2)
- [ ] 게이트를 사이에 둔 행위가 다른 모듈에 있다 — **10건 중 9건.** G2 1건은 순환 금지와 충돌해 예외, 이유 §9-1
- [x] 모든 모듈에 아키타입 부여 · 분포 해석 (§2-2 · §2-3)
- [x] 의존 그래프 순환 0 · 모두가 쓰는 M13 이 말단 (§6-1). DB 뷰 역방향 1건은 고칠 방향을 §9-4 에 적음
- [x] 도면이 관점별 4장이고 각각 «읽는 법»이 붙었다 (§4~§7)
- [x] 도면 하나의 요소 25개 이하 — ① 23 · ② 24 · ③ 13 · ④ 15
- [x] §1-2 에 요소·관계 표기표가 실렸다
- [x] 렌더 확인 — 4개 도면 모두 렌더 서버 컴파일 HTTP 200 · image/svg+xml · Syntax Error 없음, 인코딩 URL 최대 1533자(4096자 이하). 지시에 따라 렌더 링크는 싣지 않음
- [x] 표에 있는 ArchiMate 매크로명만 썼다
- [x] 관련 문서 경로가 전체 절대경로로 한 행에 하나씩 적혔다
- [x] 상류에 없는 모듈·외부시스템·기술요소를 만들지 않았다 (§9-10 · 11)
- [x] 이모지·긴 URL 노출이 없다