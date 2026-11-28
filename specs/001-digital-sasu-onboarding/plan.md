# Implementation Plan: 디지털 사수 온보딩 시뮬레이터 (가칭)

**Branch**: `001-digital-sasu-onboarding` | **Date**: 2026-11-07 (2026-11-18 명확화 반영) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-digital-sasu-onboarding/spec.md`, `design/` 설계도면, `Intent-Plan.md`, `Intent-Implement.md`

## Summary

신입사원이 업무 프로그램을 재현한 웹 샌드박스에서 실습하고, SOP 조문 근거로 검증된 AI 피드백과 Rubric 채점을 받으며, HR이 수료까지 처리하는 시스템을 만든다.

Vue.js 프런트엔드와 Node.js 백엔드를 REST API로 분리하고, 백엔드는 SD_04의 모듈 경계를 지키는 모듈러 모놀리스로 둔다. DB는 `design/ddbm_ddl.sql`을 기준선으로 삼고 [data-model.md](./data-model.md)의 변경을 번호 붙은 마이그레이션으로 적용한다. 게이트는 화면, 서비스, DB 제약의 세 층에서 강제한다. AI, SSO, 수료증 발급은 어댑터로 분리해 외부 정보가 없어도 시험용 구현으로 전 기능을 검증한다.

## Technical Context

**Language/Version**: TypeScript 5.x, Node.js 20 LTS(`Intent-Plan.md` 지정, 지원 종료 위험은 [research.md R1](./research.md))

**Primary Dependencies**:
- 프런트엔드: Vue.js 3.4+(Composition API), Vite 5, Pinia 2, Vue Router
- 백엔드: Express 4, mysql2 3(ORM 없이 SQL 쿼리)

**Storage**: MariaDB(문서 검증 버전 12.0.2, 팀 DB 버전은 구현 착수 시 점검). 접속 정보는 환경 변수로만 받는다.

**Testing**: Vitest(단위), Supertest(계약·게이트), Playwright(화면 흐름), 일회용 MariaDB 컨테이너(스키마 위반 거부 시험)

**Target Platform**: Linux 서버의 Docker 컨테이너, Nginx 리버스 프록시·HTTPS, GitLab CI/CD. 도메인 `p14.sumzip.com`, 프런트엔드 9514, 백엔드 9534(호스트 nginx `p14.conf`가 192.168.0.19:9514로 전달, 2026-11-18 소유자 지시. `Intent-Implement.md`의 P14·9514·9534에서 변경)

**Project Type**: 웹 애플리케이션(프런트엔드 + 백엔드)

**Performance Goals**: 단계 제출의 95%가 AI 허용 응답 시간 30초 안에 피드백을 받는다(SC-006, A4). 파일럿 동시 실습 50명(A14). 그 밖의 성능 수치는 두지 않는다(헌장 원칙 IV).

**Constraints**: 헌장 원칙 I~IV, SD_04의 단일 쓰기 소유와 의존 순환 금지, 원본 민감 값 미저장, SD_05 스타일 준수

**Scale/Scope**: 화면 8개와 추가 화면([ui-routes.md](./contracts/ui-routes.md)), 모듈 14개, 테이블 52개, 게이트 10개, 사용자 스토리 7개

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 원칙 | 확인 질문 | 설계 전 | 설계 후 | 충족 방법 |
|---|---|---|---|---|
| I 근거 조문 | 근거 없이 도달하는 AI 문장이나 점수 경로가 없는가? | 통과 | 통과 | 응답 본문은 `v_feedback_display` 표시본만 API로 나간다. 게시·채점·전문가 확정은 트리거로 연결 조문을 강제한다 |
| II 게이트 우회 | 모든 게이트에 쓰기 경로 강제와 거부 시험이 있고 우회 경로가 없는가? | 통과 | 통과 | G0~G9별 쓰기 거부 시험. 게이트 해제 API는 외부에 노출하지 않는다([R8](./research.md)) |
| III 원본 민감 값 | 어떤 저장 위치와 전송 경로에도 원본이 들어갈 자리가 없는가? | 통과 | 통과 | 원본은 요청 처리 중 메모리에서만 다루고 버린다([R5](./research.md)). 자유 입력은 전송·저장 전 점검, 로그는 값 비기록 |
| IV 수치 출처 | 모든 수치에 출처가 있거나 미해결로 등록되어 있는가? | 통과 | 통과 | 아래 수치 표 참조. 출처 없는 값은 기본값을 두지 않고 설정 필수로 둔다 |

**이 계획에 쓰인 수치**

| 수치 | 출처 |
|---|---|
| 버전(Vue 3.4+, TS 5, Vite 5, Pinia 2, Node 20, Express 4, mysql2 3) | `Intent-Plan.md` |
| 포트 9514, 9534 | `Intent-Implement.md` |
| 30초, 50명, 80% | `spec.md` 수치 출처 기록(소유자 결정) |
| 응답 시간 중앙값 10초 | `spec.md` SC-017(소유자 결정 2026-11-18). 시험 목표값이며 서버 설정이 아니다 |
| 무동작 로그아웃 30분, 데이터 보존 3년 | `spec.md` 수치 출처 기록(소유자 결정 2026-11-18). 설정값이며 설정이 없으면 기동하지 않는다 |
| 원본 파일 크기 상한 | **자료 없음 — 확인 필요**. 값이 설정되기 전에는 원본 반입 기능이 꺼진다 |

## Project Structure

### Documentation (this feature)

```text
specs/001-digital-sasu-onboarding/
├── spec.md
├── design-review.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── openapi.yaml
│   └── ui-routes.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks 산출물
```

### Source Code (repository root)

```text
backend/
├── migrations/               # 001 기준선(ddbm_ddl.sql 변환) + 변경분
├── seeds/                    # 합성 시드, 시험용 표시
├── src/
│   ├── app.ts
│   ├── platform/             # db, 설정, 로그(값 비기록), 세션, 오류 형식
│   ├── adapters/             # sso, llm, certificate: 실제 + 시험용 구현
│   └── modules/
│       ├── m01-identity/     # 인증, 역할(보안 담당자 포함)·전환, 전문가 직무, 공휴일, 보존 비식별화
│       ├── m02-intake/       # 반입, 변환 엔진
│       ├── m03-prechecks/    # 잔존 점검, 보안성 검토 기록(반입 건·AI 공급원)
│       ├── m04-loading/      # 탑재 승인
│       ├── m05-reference/    # SOP, 오류 원문, 클론 화면 정의
│       ├── m06-authoring/    # 시나리오 저작·게시
│       ├── m07-curriculum/   # 편성·배정
│       ├── m08-practice/     # 실습, 입력 검증
│       ├── m09-feedback/     # 디지털 사수, G5
│       ├── m10-grading/      # 채점, 이의, 전문가 확정
│       ├── m11-completion/   # KPI, 수료 판정, 수료 기준
│       ├── m12-certificate/  # 수료증 발급
│       ├── m13-evidence/     # 게이트 기록, 요청, 역추적
│       └── m14-llm-gateway/  # AI 전송 단일 지점, 전송 기록, 민감 점검
└── tests/
    ├── schema/               # DB 위반 거부(V01~)
    ├── contract/             # API 계약, 게이트 G0~G9
    └── unit/

frontend/
├── src/
│   ├── styles/               # SD_05 토큰
│   ├── components/           # C1~C6 공통 컴포넌트
│   ├── pages/                # D0, S0~S6, 전문가 검토, 역할 관리
│   ├── clone/                # 클론 프레임(서비스 토큰 미적용)
│   ├── stores/
│   └── api/                  # openapi.yaml에서 생성한 타입
└── tests/e2e/

deploy/                       # Dockerfile, compose, nginx 설정
.gitlab-ci.yml
.env.example                  # 키 이름만, 값 없음
```

**Structure Decision**: `Intent-Plan.md`의 프런트엔드·백엔드 분리 구조를 따른다. 백엔드 폴더는 SD_04 모듈과 1:1로 맞추고, 의존 방향과 테이블 쓰기 소유를 CI에서 자동 검사한다([R3](./research.md)).

## 사용자 스토리별 구현 범위

| 스토리 | 모듈 | 화면 | 주요 요구사항 |
|---|---|---|---|
| 공통 기반 | M01, M13, platform | D0, S0, C1~C6, 역할 관리, 역할 전환 | FR-001~007, 040~044, 080~085 |
| US1 실습·피드백 | M08, M09, M14, M05 | S4 | FR-033, 045~055, 067 |
| US2 저작·게시 | M06, M05 | S2 | FR-020~026 |
| US3 비식별 탑재 | M02, M03, M04 | S1 | FR-010~015 |
| US4 채점·이의 | M10 | S5-A, S5-B | FR-056~062 |
| US7 전문가 확정 | M10 | 전문가 검토 | FR-057, 063~066 |
| US5 편성·배정 | M07 | S3 | FR-030~033 |
| US6 성과·수료 | M11, M12 | S6 | FR-070~076 |

**구현 순서**: 공통 기반 → US3·US2(콘텐츠) → US1 → US4 → US7 → US5 → US6. 명세의 P1이 시드 데이터로 독립 시험 가능하므로, US1은 US2·US3 화면 완성을 기다리지 않고 시드로 먼저 시험할 수 있다.

## 설계 이탈 기록

헌장 위반은 없다. 설계서와 달라지는 항목만 적는다. 상세는 [data-model.md](./data-model.md)와 [research.md](./research.md)에 있다.

| 이탈 | 이유 | 더 단순한 대안을 버린 이유 |
|---|---|---|
| 모듈 M14 신설(SD_04는 13개) | M09·M10이 모두 AI를 호출하므로 전송 기록의 단일 쓰기 소유를 지키려면 전용 모듈이 필요하다 | 각자 호출하면 전송 기록 쓰기 주체가 둘이 되고 민감 점검이 중복된다 |
| `POST /gates/{code}/clear`, `POST /evidence` 외부 미노출(SD_04 §8) | 외부에 열면 원칙 II의 우회 경로가 된다 | 권한으로 막는 방안은 강제 해제 권한을 만드는 것과 같다 |
| G6 응답 201(SD_01 §9는 채점 409) | UC5 E1은 미채점 상태 저장이 정상 흐름이다 | 409로 끝내면 저장 결과를 보여 줄 수 없다 |
| 테이블 9개 추가(`expert_job`, `holiday` 포함), 뷰·트리거 변경, `security` 역할 신설 | 보안성 검토 결과 입력과 AI 전송 기록 열람을 IT와 분리(직무 분리)해야 FR-043과 충돌하지 않는다. 시나리오당 진행 중 1개와 선착순 확정은 DB 제약으로 강제 | 앱 검사만으로는 동시 요청에서 원칙 II의 쓰기 경로 강제가 깨진다 |
| (이전 항목) 테이블 7개 추가, 뷰·트리거 변경 | 설계 결함 F1~F8과 확인 답변 Q1~Q3 반영 | [design-review.md](./design-review.md) 참조 |

## 착수 전 필요 자료

없어도 시험용 구현으로 개발과 검증은 진행한다. 표의 "막히는 것"만 보류된다.

| 자료 | 제공 주체 | 막히는 것 |
|---|---|---|
| 서버 접근, DNS, TLS 인증서, GitLab 저장소 | 프로젝트 소유자 | `p14.sumzip.com` 배포 |
| 팀 DB의 버전과 트리거 생성 권한, 대상 DB가 비어 있는지 | 프로젝트 소유자 | 팀 DB 마이그레이션([R4](./research.md)) |
| 사내 SSO 연동 정보 | IT 부서 | 실제 사내 운영 |
| 법정 공휴일 목록 | IT 담당자가 시스템에 등록 | 영업일 계산(없으면 토·일만 제외) |
| AI 공급원 선정과 보안성 검토 통과 | IT·보안 부서 | 실제 AI 피드백 |
| 수료증 발급 시스템 연동 방식 | HR | 실제 발급 |
| SOP 데이터셋, 대상 프로그램 화면·검증 규칙·오류 원문 | 현업 | 실제 콘텐츠 |
| 민감 항목 식별 기준, 원본 파일 크기 상한 | 보안 부서 | 실제 원본 반입 |

## Complexity Tracking

헌장 위반이 없어 기록할 항목이 없다.
