# Quickstart: 2차 개선 검증 가이드

2차 구현이 끝났음을 확인하는 절차다. 아직 2차 코드가 없으므로 지금은 실행할 수 없고, 명령과 기대 결과는 구현이 맞출 계약이다. 1차 검증(`specs/001-digital-sasu-onboarding/quickstart.md`)은 **모두 그대로 다시 통과해야 한다**(RG-24).

## 준비

- 배포 조건(1차와 같음): 도메인 `p14.sumzip.com`, 프런트엔드 9514, 백엔드 9534, 서비스 운영 스크립트 `./check_project.sh`.
- DB: `.env`가 가리키는 DB에 적용한다. 팀 DB `ABC9pioneer14`로 옮길지는 research P2-R15의 소유자 확인을 따른다.
- 적용은 data-model.md §4.2 순서로 한다: 백업 → 스냅숏 → `npm run migrate` → 비교 → 재기동.
- 시험 환경 표지: `APP_ENV`가 `production`이 아니고 `TEST_AUTH_ENABLED=true`, `TEST_LLM_ENABLED=true`(1차 설정 검사가 운영에서 이 조합을 막는다).
- 시드: 2차 시드(`backend/seeds/scenarios.ts` 보강)는 대상 레코드·재표시 항목·해설·평가 기준 항목이 들어간 **새 판**을 만든다. 기존 판은 건드리지 않는다.

```bash
pm2 stop p14-backend p14-frontend
cd backend && npx tsx --env-file=../.env migrations/tools/snapshot.ts --out ../backups/pre-002.json
npm run migrate
npx tsx --env-file=../.env migrations/tools/snapshot.ts --compare ../backups/pre-002.json   # Q2~Q6
cd .. && ./check_project.sh restart && ./check_project.sh verify
```

## 자동 검증

```bash
cd backend && npm run test:schema       # 1차 V01~ + 2차 V2-01~ (새 트리거·뷰)
cd backend && npm run test:contract     # 1차 게이트 G0~G9 + 2차 계약(아래 표)
cd backend && npm run test:unit         # ruleCorrect 공유, 세 줄 조립, 득점률
cd backend && npm run lint:boundaries   # 쓰기 소유(2차 항목 포함), 금지어 '종단'
cd frontend && npm run test:unit && npm run test:e2e
```

| 시험 | 확인 내용 | FR / SC |
|---|---|---|
| V2-01 | 게시 판의 `target_record_no`·`explanation_text`·`criterion_summary` 수정과 새 테이블 행 추가·삭제 거부 | FR-253, RG-08 |
| V2-02 | 연결 조문 번호 없는 해설·기준 요약 저장 거부, 게시 직전 조문 연결 해제 시 게시 거부 | FR-227, P2-R3 |
| V2-03 | 서술이 아닌 단계에 `rubric_criterion` 거부, 다른 단계 항목을 빠진 항목으로 기록 거부 | FR-266·267 |
| V2-04 | `v_run_objective_rate` = `v_objective_rate`(배정 실습) | SC-205 |
| V2-05 | `test_mode=TRUE` 실습이 판정 대상·전문가 큐·관리자 채점·KPI에 없음 | FR-214 |
| C2-01 | 신입사원 역할 요청의 `llmMode`가 무시됨(제출·질문·최종 제출 3경로) | FR-212, SC-206 |
| C2-02 | 같은 제출에 대해 `verdict` = 채점 점수(만점/0점), 모든 `llmMode`에서 동일 | FR-201·215, SC-203 |
| C2-03 | 질문 턴의 `isCorrect`가 null이고 답변에 판정 문구가 없음, '계산' 질문에 계산식 포함 | FR-231·232, SC-202 |
| C2-04 | 오답 제출에 `myAnswer`가 늘 있음. AI 출처 줄은 `mismatch`·`timeout`에서 null, 전문가 출처 줄은 유지 | FR-222·224 |
| C2-05 | 모범 답안 값이 피드백·결과 응답 어디에도 없음 | FR-225·268, RG-11 |
| C2-06 | 마지막 단계 제출 뒤 `nextActionShown`이 '최종 제출로 채점을 받으세요' | FR-284 |
| C2-07 | 결과 응답의 `criteria.pct`가 `completion_criteria` 현재 값과 같음, 상태별 `verdict` | FR-261~264 |
| C2-08 | 시험 환경 admin·it의 유효 권한에 실습·시험 권한 있음, 운영 설정에서는 없음 | FR-213 |
| E2-01 | 첫 화면 시작 버튼 → 로그인 창, 초점 이동·복귀(로컬 9514와 `https://p14.sumzip.com` 둘 다) | FR-291, SC-208 |
| E2-02 | 오류 표시 시 다른 칸의 `boundingBox` 변화 0, 숫자 칸 쉼표·문자·붙여넣기 거름, 날짜 선택기 | FR-271~274, SC-207 |
| E2-03 | 시도 전 오류 모양 0건, 시도 후 오류 모양과 초점 이동 | FR-281·282 |
| E2-04 | `getByRole('radio', { name: '일할 계산 적용' })`로 선택 가능, 좁은 폭(`page.setViewportSize`)에서 조문 패널 '닫기' 전체 노출 | FR-301·302, SC-209 |

## 수동 시나리오

| # | 역할 | 절차 | 기대 결과 | 근거 |
|---|---|---|---|---|
| 1 | 비로그인 | 첫 화면 접속, '로그인하고 시작하기' | 시험 계정 선택 창이 바로 열림. 펼치기 전 G0~G9·UC·FR·RBAC 없음, 잠금 사유는 보임 | US5 |
| 2 | 신입 | 2차 시드 판으로 실습 시작, 1단계에서 '일할 계산 미적용' 제출 | 내 답 / 조문 기준 / 차이(입사일 11-10, PAY-3.1), '전문가 해설' 배지. 진행 표시 주황 '오답·재시도 권장', 재시도 안내가 먼저 | US1-1,3 |
| 3 | 신입 | 같은 상태에서 "왜 일할 계산인가요? 계산식도 알려주세요" | 판정 문구 없음, 계산식과 이 문제 값의 계산 과정 | US1-2 |
| 4 | 신입 | 1단계 다시 제출해 맞힘 | 초록 '정답' | US1-4 |
| 5 | 신입 | 2단계(입력 폼) 진입 | 레코드 #3 자동 선택, '이 단계에 필요한 정보: 입사일 11-10' | US2-1,2 |
| 6 | 신입 | 레코드를 #1로 바꿔 제출 | '문제의 대상은 레코드 #3입니다' 안내 | US2-3 |
| 7 | 신입 | 날짜 칸 오류, 근무 일수에 '1,0a' 입력, 입사일 칸 선택 | 다른 칸 안 밀림, '10'만 남고 숫자만 안내, 날짜 선택기 | US4-1~3 |
| 8 | 신입 | 분기 단계 처음 열기 → 선택 없이 제출 | 처음엔 빨간 문구 없음 → 제출 뒤 '처리 방법을 하나 고르세요' 오류와 선택지 초점 | US4-4 |
| 9 | 신입 | 마지막 단계 제출 | '최종 제출로 채점을 받으세요', '종단'·'다음 단계로 진행하세요' 없음 | US4-5 |
| 10 | 신입 | 최종 제출 후 결과(객관 30/40) | 상단 "수료 기준 80% 대비 현재 객관 득점률 75% · 미달", 서술 '빠진 기준: …' | US3-1,2 |
| 11 | 신입 | 시험용 AI 메뉴 찾기, 개발자 도구로 `llmMode: mismatch` 넣어 제출 | 메뉴 없음, 결과는 기본 동작 | US6-1 |
| 12 | 관리자·IT | 시험 환경에서 실습 목록 → 실습, 메뉴로 '불일치'·'장애' | 메뉴 있음. AI 출처 줄 대신 조문 원문, 전문가 해설 줄은 유지, 진행 표시 판정 불변. 결과에 '시험 모드' | US6-2, FR-215 |
| 13 | HR·전문가·관리자 | 12번 뒤 성과 집계·전문가 큐·채점 관리 확인 | 시험 실습 없음 | FR-214 |
| 14 | 신입 | 2차 이전 판(대상·해설 없음)으로 실습 | 첫 레코드 기본 + '대상 레코드 안내가 없습니다' 문구, AI 세 줄(또는 원문 대체). 과거 피드백 기록은 1차 모양 그대로 | Edge Cases, RG-15 |
| 15 | 전문가 | 저작에서 조문 번호 없는 해설 저장, 대상 레코드 비우고 게시 조건 보기 | 저장 거부와 사유 / NO_TARGET 경고(게시 가능), NO_EXPLANATION 안내 | FR-227·253 |
| 16 | 스크린리더 사용자 | VoiceOver·NVDA로 선택지 탐색, 좁은 화면에서 조문 패널 | 선택지 문구로 읽힘 / '닫기'가 늘 보임, Esc 후 칩으로 초점 복귀 | US7 |

## 회귀 확인 (깨지면 안 되는 조건)

- 1차 quickstart 수동 시나리오 1~24 전부를 2차 배포 뒤 다시 실행한다. 특히 4번(AI 일치/불일치/지연)은 2차 세 줄 규칙과 함께 본다.
- `./check_project.sh verify`(역할별 로그인·RBAC·실습→채점 흐름)가 로컬과 도메인 둘 다 통과해야 한다.
- 헌장 점검: 1차 quickstart의 "헌장 점검" 절과 이 계획 plan.md의 Constitution Check를 함께 확인한다.
