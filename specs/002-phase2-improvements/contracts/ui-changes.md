# UI 변경 계약 (2차)

1차 화면 계약(`specs/001-digital-sasu-onboarding/contracts/ui-routes.md`)의 경로·권한은 그대로다. 아래는 화면별 변경점과 고칠 파일이다. 새 경로는 없다.

| 화면 (경로) | 파일 | 변경 | FR |
|---|---|---|---|
| 대시보드 `/` | `frontend/src/pages/D0Dashboard.vue`, `App.vue`, `stores/session.ts` | 시작 버튼은 공통 `openLogin(trigger)`를 쓰고 닫힐 때 초점을 복귀한다. 로그인 전 첫 화면은 '무엇을 연습하나요' → '어떻게 시작하나요' 순서다. 기능 단계 번호·UC·게이트·RBAC 표는 `<details>` '자세히 보기'로 접어 두되 잠금 사유는 접지 않는다. 로그인 후 영역은 그대로 | FR-291~294 |
| 로그인 창 | `frontend/src/components/LoginDialog.vue` | 열릴 때 초점을 창 안으로, 닫힐 때 trigger로 옮긴다. 여는 클릭이 바깥 클릭 닫기로 이어지지 않게 한다(P2-R13 원인 확인 뒤 확정) | FR-291 |
| 모의 실습 `/practice/:runId` | `frontend/src/pages/S4Practice.vue` | 시험 메뉴는 `canUseTestLlm`일 때만 렌더링한다. 진행 표시는 `verdict`를 쓴다. 디지털 사수 턴은 '내 답 / 조문 기준 / 차이'와 출처 배지('전문가 해설'·'AI 생성')로 보이고, 질문 턴은 `answer`만 보인다(판정 문구 없음). `legacy` 턴은 1차 방식으로 보인다. 입력 폼 진입 시 `recIdx`를 대상 레코드로 맞추고 '이 단계에 필요한 정보'(recall)를 보인다. 오답 직후 '다음 단계로'는 보조 버튼으로, 재시도 안내를 먼저 보인다. 문구: '마지막 단계까지 모두 제출해야 합니다', 마지막 단계 뒤 '최종 제출로 채점을 받으세요'. 선택지 라디오는 `id`/`for`로 명시 연결한다. 결과·실습에 '시험 모드' 배지 | FR-211, 221~227, 231~235, 241~245, 251~255, 281~284, 301 |
| 진행 표시 (공통) | `frontend/src/components/ProgressRail.vue` | 상태를 `correct`(정답·✓·초록), `incorrect`(오답·재시도 권장·!·주황), `submitted`(제출함), `current`, `blocked`, `todo`로 늘린다. 글자가 주, 아이콘·색은 보조(아이콘 `aria-hidden`). `done`은 1차 다른 화면(역할별 진행 표시)을 위해 남겨 둔다 | FR-241~243 |
| 사유 버튼 (공통) | `frontend/src/components/ReasonButton.vue` | `attempted` 상태를 더한다. 시도 전에는 중립 안내, 누른 뒤에는 오류 모양으로 보이고 원인 위치로 이동(`focusTarget` prop)한다. `aria-describedby`는 그대로 | FR-281·282 |
| 클론 프레임 | `frontend/src/clone/CloneFrame.vue` | 칸마다 고정 높이 오류 줄을 둔다. 숫자 칸은 숫자 외 글자를 거르고 안내한다. 날짜 칸은 `type="date"`. 규칙 검사 함수(`rules.ts`)는 서버와 같은 사본 그대로 | FR-271~275 |
| 조문 패널 | `frontend/src/components/ClauseDrawer.vue`, `CiteChip.vue` | 머리글 sticky, 너비 `min(100vw, 기존)`, 본문만 스크롤. 닫힐 때 연 칩으로 초점 복귀 | FR-302·303 |
| 채점 결과 `/gradings/:id` | `frontend/src/pages/S5AGradingResult.vue` | 상단(타일 위)에 "수료 기준 {pct}% 대비 현재 객관 득점률 {rate}% · 충족/미달/판정 전"과 '최종 수료는 과정 전체 판정으로 정합니다' 안내를 보인다. 서술 제외 안내, 미션이 여럿이면 시나리오 득점률을 함께 보인다. 감점 사유 칸에 빠진 기준 항목 목록, 항목 미구분 판 안내. '시험 모드' 배지 | FR-261~268 |
| 시나리오 저작 `/authoring/:versionId` | `frontend/src/pages/S2Authoring.vue` | 미션별 대상 레코드 번호 입력. 단계별 기준 요약·재표시 항목, 선택지별 해설, 입력 칸별 해설, 서술 단계 평가 기준 항목(추가·삭제·순서)을 입력한다. 연결 조문 번호가 없으면 저장 전 안내하고, 서버 400 메시지를 보인다. 게시 조건 목록에 EXPL_UNLINKED·NO_TARGET·NO_EXPLANATION이 나온다 | FR-227, 253, 267 |
| 전문가 검토 상세 `/expert/queue/:kind/:id` | `frontend/src/pages/E1ExpertDetail.vue` | 서술 확정 때 빠진 기준 항목 선택(선택 사항) | FR-266 |
| 관리 화면 집계 | `S5BGradingAdmin.vue`, `E1ExpertQueue.vue`, `S6Completion.vue`, `D0Dashboard.vue`(로그인 후) | 서버 뷰가 시험 실습을 빼므로 화면 변경은 없다. 확인 시험만 둔다 | FR-214 |

## 문구 표 (FR-202: 화면·서버 동일)

| 위치 | 1차 | 2차 |
|---|---|---|
| 최종 제출 비활성 사유(S4) | 종단까지 모든 단계를 제출해야 합니다 | 마지막 단계까지 모두 제출해야 합니다 |
| 최종 제출 거부(서버) | 종단까지 모든 단계를 제출해야 최종 제출할 수 있습니다 | 마지막 단계까지 모두 제출해야 최종 제출할 수 있습니다 |
| 게시 조건 BACKWARD(서버) | …앞 단계로 되돌아가 종단이 없습니다 | …앞 단계로 되돌아가 마지막 단계가 없습니다 |
| 마지막 단계 뒤 다음 행동 | 다음 단계로 진행하세요 | 최종 제출로 채점을 받으세요 |
| 질문 턴 판정 | 기준에 맞게 처리했습니다 | (없음) |
| 오답 제출 피드백 | 제출 내용이 ○○의 기준과 다릅니다… | 내 답 / 조문 기준 / 차이 세 줄 |
| 서술 감점 사유 | 평가 기준 중 일부가 답안에 없음 (○○ 기준) | 빠진 기준: {항목들} ({조문코드}) |
