<script setup lang="ts">
// D0 초기 대시보드 (FR-003, T043): 서비스의 주요 기능과 업무 흐름을 한눈에 보이고, 잠금 사유를 글자로 붙인다.
// 로그인 전에는 개인 작업 내용 없이 기능 소개만, 로그인 후에는 역할에 맞는 현황을 표로 보인다(KPI 차트 없음).
import { computed, onMounted, ref } from 'vue'
import { api } from '../api/client'
import { JOB_LABEL, ROLE_LABEL } from '../api/labels'
import { useSession } from '../stores/session'
import StatusBadge from '../components/StatusBadge.vue'

interface Feature { key: string; step: number; uc: string; title: string; summary: string; route: string; roles: string[]; gates: string[]; state: 'available' | 'locked' | 'restricted'; lockReason: string | null }
interface Matrix { roles: { key: string; label: string }[]; permissions: { key: string; label: string; roles: string[]; testOnlyRoles?: string[] }[] }
interface Summary {
  pipeline: { key: string; label: string; value: number; sub: string }[]
  gates: { gate_code: string; gate_name: string; current_blocks: number }[]
  curricula: { name: string; job_family: string; assigned: number; all_done: number; met: number; issued: number; pending: number }[]
  grading: { display_status: string; n: number }[]; permissions: string[]
}
interface Item { kind: string; title: string; detail: string; route: string; count: number; tone?: string }
const s = useSession()
const features = ref<Feature[]>([])
const matrix = ref<Matrix | null>(null)
const summary = ref<Summary | null>(null)
const work = ref<Item[]>([])
const err = ref('')

onMounted(async () => {
  try {
    const f = await api<{ features: Feature[]; matrix: Matrix; testAuth: boolean; testLlm: boolean }>('/dashboard/features')
    features.value = f.features; matrix.value = f.matrix; s.testAuth = f.testAuth; s.testLlm = f.testLlm
    if (s.loggedIn) [summary.value, work.value] = await Promise.all([api<Summary>('/dashboard/summary'), api<Item[]>('/worklist')])
  } catch (e) { err.value = (e as Error).message }
})
const FLOW = [
  { key: 'intake', n: 1, title: '비식별 탑재', who: 'IT·보안', gates: 'G0·G1', desc: '마스킹·합성 변환, 잔존 점검, 보안성 검토' },
  { key: 'authoring', n: 2, title: '시나리오 저작', who: '현업 전문가', gates: 'G2', desc: '단계마다 SOP 조문 연결, Rubric, 게시' },
  { key: 'curriculum', n: 3, title: '편성·배정', who: 'HR', gates: 'H3', desc: '게시 판으로 과정 편성, 신입사원 배정' },
  { key: 'practice', n: 4, title: '모의 실습', who: '신입사원', gates: 'G4·G5', desc: '클론 화면 입력, 디지털 사수 피드백' },
  { key: 'grading', n: 5, title: '채점·확정', who: '신입·전문가', gates: 'G6·G7', desc: 'Rubric 채점, 이의, 전문가 확정' },
  { key: 'completion', n: 6, title: '수료 처리', who: 'HR', gates: 'G8·G9', desc: '객관 득점률 80% 판정, 수료증 발급' }
]
const pipe = (k: string) => summary.value?.pipeline.find((p) => p.key === k)
const blocked = computed(() => (summary.value?.gates ?? []).reduce((a, g) => a + Number(g.current_blocks), 0))
const available = computed(() => features.value.filter((f) => f.state === 'available'))
const others = computed(() => features.value.filter((f) => f.state !== 'available'))
// 2차 (FR-292·293, R2-9): 로그인 전에는 '무엇을 연습하나요 → 어떻게 시작하나요'를 먼저, 내부 정보(게이트·UC·권한표)는 '자세히 보기'에 접어 둔다
const guest = computed(() => !s.loggedIn)
const PRACTICE = [
  { t: '실제 업무 화면과 같은 연습 화면', d: '급여·회계·영업 프로그램을 그대로 재현한 화면에 직접 입력해 봅니다. 실제 업무에는 영향이 없습니다.' },
  { t: '틀리면 이유를 알려 주는 디지털 사수', d: '내가 고른 답, 사규가 요구하는 것, 둘의 차이를 한 줄씩 알려 줍니다. 궁금한 점은 바로 물어볼 수 있습니다.' },
  { t: '채점과 수료 기준 확인', d: '미션을 마치면 단계별 점수와 감점 이유, 수료 기준까지 얼마나 남았는지 볼 수 있습니다.' }
]
const START = ['로그인하고 시작하기를 눌러 사내 계정으로 로그인합니다', '내 실습에서 배정된 시나리오를 고릅니다', '단계마다 제출하고 디지털 사수의 피드백을 확인합니다']
</script>
<template>
  <div class="page dash">
    <section class="hero">
      <div>
        <p class="eyebrow">전임자 없는 부서를 위한 실무 온보딩</p>
        <h1>전임자가 없어도,<br />신입사원이 실무를 안전하게 연습합니다</h1>
        <p>사내 업무 프로그램을 재현한 연습 화면에서 모의 실습을 하고, AI ‘디지털 사수’에게서 사규(SOP) 조문을 근거로 한 교정 피드백을 받습니다.
          모든 실습 데이터는 원본 개인정보 없이 마스킹·합성된 값입니다.</p>
        <div v-if="!s.loggedIn" class="cta">
          <button class="ds-btn primary lg" data-testid="start-login" @click="s.openLogin($event.currentTarget)">로그인하고 시작하기</button>
          <span class="muted">오른쪽 위 <b>로그인</b>에서 역할별 시험 계정을 고를 수 있습니다</span>
        </div>
        <div v-else class="cta">
          <span class="ds-badge done">{{ ROLE_LABEL[s.me!.activeRole] }}</span>
          <span><b>{{ s.me!.nameMasked }}</b> 님, 현재 역할로 이용할 수 있는 기능은 {{ available.length }}개입니다.</span>
          <router-link to="/work" class="ds-btn primary">내 작업 목록</router-link>
        </div>
      </div>
      <ul v-if="!guest" class="values" aria-label="서비스 원칙">
        <li><b>I</b><span><strong>근거 있는 피드백</strong>AI 문장은 해당 단계에 연결된 SOP 조문만 인용할 때 표시하고, 그 밖에는 조문 원문으로 대체합니다.</span></li>
        <li><b>II</b><span><strong>우회 없는 통제 지점</strong>G0~G9 조건을 못 채우면 진행을 막고 사유·해제 주체·다음 행동을 알려 줍니다. 관리자도 해제할 수 없습니다.</span></li>
        <li><b>III</b><span><strong>원본 민감 값 미저장</strong>반입한 원본 값은 메모리에서만 다루고 변환 값만 남깁니다.</span></li>
        <li><b>IV</b><span><strong>수치의 출처</strong>수료 80%, 무동작 30분, AI 응답 30초 등 모든 운영 수치는 결정 출처를 기록합니다.</span></li>
      </ul>
    </section>

    <p v-if="err" class="ds-inline-warn" role="alert">{{ err }}</p>

    <template v-if="guest">
      <div class="section-title"><h2>무엇을 연습하나요</h2></div>
      <ul class="practice">
        <li v-for="p in PRACTICE" :key="p.t" class="panel"><strong>{{ p.t }}</strong><p>{{ p.d }}</p></li>
      </ul>
      <div class="section-title"><h2>어떻게 시작하나요</h2></div>
      <ol class="howto">
        <li v-for="(h, i) in START" :key="i"><span class="fn">{{ i + 1 }}</span>{{ h }}</li>
      </ol>
    </template>

    <div v-if="!guest" class="section-title"><h2>업무 흐름</h2><span>여섯 단계가 이어지며, 단계마다 통제 지점(게이트)이 있습니다{{ summary ? ' · 실시간 집계' : '' }}</span></div>
    <ol v-if="!guest" class="flow">
      <li v-for="f in FLOW" :key="f.key" class="flow-step">
        <div class="fhead"><span class="fn">{{ f.n }}</span><strong>{{ f.title }}</strong><span class="ds-badge draft">{{ f.gates }}</span></div>
        <div class="fwho">{{ f.who }}</div>
        <template v-if="pipe(f.key)"><div class="fval">{{ pipe(f.key)!.value }}</div><div class="flabel">{{ pipe(f.key)!.label }}</div><div class="fsub">{{ pipe(f.key)!.sub }}</div></template>
        <div v-else class="fdesc">{{ f.desc }}</div>
      </li>
    </ol>

    <template v-if="summary">
      <div class="cols">
        <section class="panel">
          <div class="phead"><h3>내 작업 목록</h3><router-link to="/work" class="ds-btn quiet sm">전체 보기</router-link></div>
          <ul class="worklist">
            <li v-for="(w, i) in work.slice(0, 7)" :key="i" :class="{ req: w.kind === 'request' }">
              <span><span v-if="w.kind === 'request'" class="ds-badge wait">요청</span><span v-else-if="w.tone" class="ds-badge" :class="w.tone">{{ w.tone === 'block' ? '차단' : '대기' }}</span>
                <router-link :to="w.route">{{ w.title }}</router-link></span>
              <strong>{{ w.kind === 'request' ? '' : w.count + '건' }}</strong>
            </li>
            <li v-if="!work.length" class="muted">처리할 작업이 없습니다</li>
          </ul>
        </section>
        <section class="panel">
          <div class="phead"><h3>통제 지점 현황</h3><span class="muted">현재 차단 {{ blocked }}건</span><router-link to="/gates" class="ds-btn quiet sm">자세히</router-link></div>
          <table class="ds-table compact">
            <thead><tr><th>게이트</th><th>이름</th><th>현재 차단</th></tr></thead>
            <tbody><tr v-for="g in summary.gates" :key="g.gate_code" :class="{ hl: g.current_blocks > 0 }">
              <td class="mono">{{ g.gate_code }}</td><td>{{ g.gate_name }}</td>
              <td><StatusBadge :value="g.current_blocks" :text="g.current_blocks > 0 ? g.current_blocks + '건' : '없음'" :tone="g.current_blocks > 0 ? 'block' : 'done'" /></td>
            </tr></tbody>
          </table>
        </section>
      </div>
      <section v-if="summary.curricula.length" class="panel" style="margin-top:16px">
        <div class="phead"><h3>과정별 진행 현황</h3><span class="muted">표만 제공합니다(차트 없음)</span></div>
        <div class="tablewrap"><table class="ds-table">
          <thead><tr><th>과정</th><th>직무</th><th>배정</th><th>전 시나리오 이수</th><th>대기 건(보류·이의·미채점)</th><th>수료 충족</th><th>수료증 발급</th></tr></thead>
          <tbody><tr v-for="c in summary.curricula" :key="c.name">
            <td>{{ c.name }}</td><td>{{ JOB_LABEL[c.job_family] }}</td><td>{{ c.assigned }}명</td><td>{{ c.all_done ?? 0 }}명</td>
            <td><StatusBadge :value="c.pending" :text="(c.pending ?? 0) + '건'" :tone="Number(c.pending) > 0 ? 'wait' : 'done'" /></td><td>{{ c.met ?? 0 }}명</td><td>{{ c.issued ?? 0 }}명</td>
          </tr></tbody>
        </table></div>
      </section>
    </template>

    <div class="section-title"><h2>주요 기능</h2><span>{{ guest ? '로그인하면 역할에 맞는 기능이 열립니다' : '번호는 업무 흐름 순서입니다 · 역할에 따라 이용 범위가 달라집니다 (RBAC)' }}</span></div>
    <div class="grid">
      <article v-for="f in [...available, ...others]" :key="f.key" class="card" :class="{ locked: f.state !== 'available' }">
        <div class="top"><span v-if="!guest" class="step">{{ f.step }}</span><h3>{{ f.title }}</h3><span v-if="!guest" class="ds-badge draft">{{ f.uc }}</span></div>
        <p>{{ f.summary }}</p>
        <div class="roles">이용 역할: {{ f.roles.join(' · ') }}<template v-if="!guest && f.gates.length"> · 통제 지점 {{ f.gates.join('·') }}</template></div>
        <div v-if="f.lockReason" class="reason" role="note">{{ f.lockReason }}</div>
        <router-link v-if="f.state === 'available'" :to="f.route" class="ds-btn primary sm">열기</router-link>
        <button v-else class="ds-btn sm" aria-disabled="true" @click="f.state === 'locked' && s.openLogin($event.currentTarget)">{{ f.state === 'locked' ? '로그인 필요' : '권한 없음' }}</button>
      </article>
    </div>

    <details v-if="guest" class="more" data-testid="more-details">
      <summary>자세히 보기 — 서비스 원칙, 업무 흐름과 통제 지점, 역할별 권한</summary>
      <ul class="values" aria-label="서비스 원칙">
        <li><b>I</b><span><strong>근거 있는 피드백</strong>AI 문장은 해당 단계에 연결된 SOP 조문만 인용할 때 표시하고, 그 밖에는 조문 원문으로 대체합니다.</span></li>
        <li><b>II</b><span><strong>우회 없는 통제 지점</strong>G0~G9 조건을 못 채우면 진행을 막고 사유·해제 주체·다음 행동을 알려 줍니다. 관리자도 해제할 수 없습니다.</span></li>
        <li><b>III</b><span><strong>원본 민감 값 미저장</strong>반입한 원본 값은 메모리에서만 다루고 변환 값만 남깁니다.</span></li>
        <li><b>IV</b><span><strong>수치의 출처</strong>수료 기준, 무동작 시간, AI 응답 시간 등 모든 운영 수치는 결정 출처를 기록합니다.</span></li>
      </ul>
      <div class="section-title"><h2>업무 흐름</h2><span>여섯 단계가 이어지며, 단계마다 통제 지점(게이트)이 있습니다</span></div>
      <ol class="flow">
        <li v-for="f in FLOW" :key="f.key" class="flow-step">
          <div class="fhead"><span class="fn">{{ f.n }}</span><strong>{{ f.title }}</strong><span class="ds-badge draft">{{ f.gates }}</span></div>
          <div class="fwho">{{ f.who }}</div><div class="fdesc">{{ f.desc }}</div>
        </li>
      </ol>
      <div class="grid">
        <article v-for="f in features" :key="f.key" class="card mini"><div class="top"><span class="step">{{ f.step }}</span><h3>{{ f.title }}</h3><span class="ds-badge draft">{{ f.uc }}</span></div>
          <div class="roles"><template v-if="f.gates.length">통제 지점 {{ f.gates.join('·') }}</template></div></article>
      </div>
      <template v-if="matrix">
        <div class="section-title"><h2>역할별 권한 (RBAC)</h2><span>한 번에 활성 역할 하나로만 동작합니다</span></div>
        <div class="tablewrap"><table class="ds-table matrix">
          <thead><tr><th>권한</th><th v-for="r in matrix.roles" :key="r.key">{{ r.label }}</th></tr></thead>
          <tbody><tr v-for="p in matrix.permissions" :key="p.key">
            <td>{{ p.label }} <span class="mono muted">{{ p.key }}</span></td>
            <td v-for="r in matrix.roles" :key="r.key" :class="{ y: p.roles.includes(r.key) }">{{ p.roles.includes(r.key) ? (p.testOnlyRoles?.includes(r.key) ? '시험 환경 한정' : '허용') : '–' }}</td>
          </tr></tbody>
        </table></div>
      </template>
    </details>

    <template v-if="matrix && !guest">
      <div class="section-title"><h2>역할별 권한 (RBAC)</h2><span>한 사용자가 여러 역할을 가질 수 있지만 한 번에 활성 역할 하나로만 동작합니다 · 화면과 API 가 같은 표를 씁니다</span></div>
      <div class="tablewrap"><table class="ds-table matrix">
        <thead><tr><th>권한</th><th v-for="r in matrix.roles" :key="r.key" :class="{ me: s.me?.activeRole === r.key }">{{ r.label }}<span v-if="s.me?.activeRole === r.key" class="sr"> (현재 역할)</span></th></tr></thead>
        <tbody><tr v-for="p in matrix.permissions" :key="p.key">
          <td>{{ p.label }} <span class="mono muted">{{ p.key }}</span></td>
          <td v-for="r in matrix.roles" :key="r.key" :class="{ y: p.roles.includes(r.key), me: s.me?.activeRole === r.key }">{{ p.roles.includes(r.key) ? (p.testOnlyRoles?.includes(r.key) ? '시험 환경 한정' : '허용') : '–' }}</td>
        </tr></tbody>
      </table></div>
      <p class="muted note">관리자는 조회·감독 역할입니다. 점수 확정, 게이트 해제, 강제 게시·강제 수료 권한은 어떤 역할에도 없습니다. 역할 부여·회수는 IT 담당자만 하며 본인 역할은 바꿀 수 없습니다.</p>
    </template>
  </div>
</template>
<style scoped>
.eyebrow{font-size:12.5px;font-weight:700;color:var(--primary);margin:0 0 6px;letter-spacing:.02em}
.cta{display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap}
.values strong{display:block;font-size:14px;margin-bottom:2px}
.flow{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:var(--sp-2);counter-reset:none}
.flow-step{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--sp-3);position:relative;min-height:140px}
.flow-step + .flow-step::before{content:"→";position:absolute;left:-12px;top:44%;color:var(--text-3);font-weight:700}
.fhead{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.fhead strong{font-size:14px}
.fn{width:22px;height:22px;border-radius:50%;background:var(--primary);color:var(--on-primary);display:grid;place-items:center;font-size:12px;font-weight:700}
.fwho{font-size:12px;color:var(--text-3);margin:2px 0 6px}
.fval{font-size:26px;font-weight:700;line-height:1.1}
.flabel{font-size:12.5px;color:var(--text-2)}
.fsub,.fdesc{font-size:12px;color:var(--text-3);margin-top:4px}
.phead{display:flex;align-items:center;gap:var(--sp-2);margin-bottom:var(--sp-3)}
.phead h3{margin:0;flex:1}
.compact th,.compact td{padding:5px 8px}
.matrix th.me,.matrix td.me{background:var(--primary-soft)}
.matrix td.y{color:var(--primary);font-weight:700}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.note{font-size:12.5px;margin-top:12px}
.practice{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--sp-3)}
.practice strong{font-size:15px}
.practice p{margin:6px 0 0;font-size:14px;color:var(--text-2)}
.howto{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2)}
.howto li{display:flex;gap:10px;align-items:center;font-size:14.5px}
.more{margin-top:var(--sp-6);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--sp-3) var(--sp-4);background:var(--surface)}
.more summary{cursor:pointer;font-weight:700}
.more .values{margin-top:var(--sp-3)}
.card.mini p{display:none}
@media (max-width:900px){.practice{grid-template-columns:1fr}}
@media (max-width:1000px){.flow{grid-template-columns:repeat(3,minmax(0,1fr))}.flow-step + .flow-step::before{display:none}}
@media (max-width:600px){.flow{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
