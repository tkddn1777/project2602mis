# UI Routes

화면, 경로, 역할의 계약이다. 화면 세부 규칙은 `design/SD_02`, 현재본 `UC_0x_화면설계.html`, `SD_05`를 따른다(`_이전본` 제외).

| 화면 | 경로 | 역할 | 근거 | 비고 |
|---|---|---|---|---|
| D0 초기 대시보드 | `/` | 비로그인 | FR-003 | 주요 기능 6개를 잠금 사유와 함께 표시 |
| L1 SSO 로그인 | `/` 대화상자 | 비로그인 | FR-001, FR-004 | G3 블록. 개인 작업 내용 비노출 |
| S0 작업 목록 | `/work` | 전체 | FR-002, FR-005 | 역할별 내용, 받은 요청이 맨 위. 역할이 둘 이상이면 헤더에 역할 전환 수단 |
| S1 비식별 탑재 | `/intake/:batchId` | it | US3 | 원본 값 열 없음 |
| S2 시나리오 저작 | `/authoring/:versionId` | expert | US2 | 게시 점검 패널 |
| S3 편성·배정 | `/curricula/:id` | hr | US5 | H3 차단 |
| S4 모의 실습 | `/practice/:runId` | trainee | US1 | 왼쪽 클론 프레임, 오른쪽 디지털 사수, 3:2 |
| S5-A 채점 결과 | `/gradings/:id` | trainee | US4 | 본인 결과만 |
| S5-B 채점 관리 | `/admin/gradings` | admin | US4 | 조회와 Rubric 등록 요청만 |
| S6 성과·수료 | `/curricula/:id/completion` | hr | US6 | 표만, 차트 없음 |
| E1 전문가 검토 | `/expert/queue`, `/expert/queue/:id` | expert | US7 | **설계서에 없음**, 신규 설계 필요 |
| R1 역할 관리 | `/admin/roles` | it | FR-006 | **설계서에 없음**, 신규 설계 필요 |
| A1 AI 공급원·전송 기록 | `/admin/llm` | security, it | FR-055, FR-084 | 검토 결과 입력과 전송 기록 열람은 security만, it는 현황 조회만 |
| H1 공휴일 관리 | `/admin/holidays` | it | A24 | **설계서에 없음**, 신규 설계 필요 |


## 공통 규칙

- 역할에 맞지 않는 경로는 진입을 막고 사유를 표시한다.
- 시험용 인증이나 시험용 AI가 켜져 있으면 전 화면에 시험용임을 고정 표시한다.
- 게이트 표현은 API의 `GateBlock`만으로 그리고, 표준 문구를 화면 코드에 다시 쓰지 않는다.
- 토스트, 강제 승인, 면책 문구, 재실습 남은 횟수, KPI 차트는 어떤 화면에도 두지 않는다.

신규 화면 3개는 SD_05 패턴과 C1~C6만으로 구성한다.
