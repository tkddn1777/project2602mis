<script setup lang="ts">
// 내 실습 목록 (US1, T086): 배정 시나리오와 현재 게시 판, 실습 이력. 진행 중 실습이 있으면 '이어하기'가 기본이고,
// 이전 판이면 "새 판 있음"을 글자로 안내한다. '새로 시작'은 기존 건이 중단으로 기록됨을 확인한 뒤에만 실행한다 (FR-033, FR-049).
// 재실습은 횟수 제한이 없고 남은 횟수를 표시하지 않는다.
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, post, ApiError } from '../api/client'
import { JOB_LABEL, fmtDate } from '../api/labels'
import NoticeBlock from '../components/NoticeBlock.vue'
import StatusBadge from '../components/StatusBadge.vue'
interface Scen { scenario_id: number; code: string; title: string; job_family: string; current_version_no: number; assigned: boolean; curriculum: string | null; run_count: number
  active_run: { run_id: number; version_no: number; started_at: string; newerVersionAvailable: boolean } | null }
interface Hist { run_id: number; scenario_id: number; code: string; title: string; version_no: number; started_at: string; ended_at: string | null; end_kind: string | null; attempts: number; display_status: string; grading_ids: string | null; retry_of: number | null; testMode?: boolean }
const router = useRouter()
const data = ref<{ scenarios: Scen[]; history: Hist[]; datasetAvailable: boolean; testMode?: boolean } | null>(null)
const err = ref('')
const confirmFresh = ref<Scen | null>(null)
const load = async () => { data.value = await api('/runs') }
onMounted(load)
async function start(sc: Scen, opts: { startFresh?: boolean; retryOf?: number } = {}) {
  err.value = ''
  try { const r = await post<{ runId: number }>('/runs', { scenarioId: sc.scenario_id, ...opts }); router.push(`/practice/${r.runId}`) }
  catch (e) { const x = e as ApiError; if (x.code === 'run_in_progress') router.push(`/practice/${x.data.runId}`); else err.value = x.message }
}
const scen = (id: number) => data.value!.scenarios.find((s) => s.scenario_id === id)
</script>
<template>
  <div v-if="data" class="page">
    <h1>내 실습</h1>
    <p class="lead">배정된 시나리오를 연습 화면에서 실습합니다. 단계마다 제출하면 저장되어 언제든 이어서 할 수 있고, 재실습은 횟수 제한이 없습니다.</p>
    <p v-if="data?.testMode" class="ds-inline-warn" role="note"><b>시험 모드</b> — 시험 환경의 관리자·IT 실습입니다. 게시된 시나리오 전체를 볼 수 있고, 결과는 수료 판정·전문가 검토·성과 집계에 들어가지 않습니다.</p>
    <NoticeBlock v-if="!data.datasetAvailable" label="실습 불가" title="탑재된 실습 데이터가 없어 실습을 시작할 수 없습니다. IT 담당자의 비식별 탑재가 끝나야 합니다." />
    <p v-if="err" role="alert" class="ds-inline-warn">{{ err }}</p>
    <div class="grid">
      <article v-for="sc in data.scenarios" :key="sc.scenario_id" class="card">
        <div class="top"><span class="mono">{{ sc.code }}</span><h3>{{ sc.title }}</h3></div>
        <p class="small">{{ JOB_LABEL[sc.job_family] }} · 현재 게시 판 v{{ sc.current_version_no }} · 실습 {{ sc.run_count }}회</p>
        <div><span v-if="sc.assigned" class="ds-badge done">배정 · {{ sc.curriculum }}</span><span v-else class="ds-badge draft">자율 실습 (이수에 반영 안 될 수 있음)</span></div>
        <template v-if="sc.active_run">
          <div class="reason" role="note">진행 중: v{{ sc.active_run.version_no }} · {{ fmtDate(sc.active_run.started_at) }} 시작
            <template v-if="sc.active_run.newerVersionAvailable"><br /><b>새 판 있음</b> (v{{ sc.current_version_no }}). 진행 중인 실습은 시작한 판으로 이어서 채점됩니다.</template></div>
          <div class="ds-btnbar">
            <router-link :to="`/practice/${sc.active_run.run_id}`" class="ds-btn primary sm">이어하기</router-link>
            <button class="ds-btn sm" @click="confirmFresh = sc">새로 시작</button>
          </div>
          <div v-if="confirmFresh?.scenario_id === sc.scenario_id" class="ds-inline-warn" role="alert">
            새로 시작하면 진행 중인 실습은 <b>중단</b>으로 기록되고(삭제되지 않음) 이수·수료 판정에서 빠집니다. 현재 게시 판 v{{ sc.current_version_no }}로 시작합니다.
            <div class="ds-btnbar" style="margin-top:6px"><button class="ds-btn sm primary" @click="start(sc, { startFresh: true })">중단하고 새로 시작</button><button class="ds-btn sm" @click="confirmFresh = null">취소</button></div>
          </div>
        </template>
        <button v-else class="ds-btn primary sm" :aria-disabled="!data.datasetAvailable" @click="data.datasetAvailable && start(sc)">{{ sc.run_count ? '다시 실습' : '실습 시작' }}</button>
      </article>
      <p v-if="!data.scenarios.length" class="muted">실습할 시나리오가 없습니다. HR 담당자의 배정을 기다리세요.</p>
    </div>
    <div class="section-title"><h2>실습 이력</h2><span>중단된 실습은 이력으로만 남고 이수·판정 대상이 아닙니다</span></div>
    <div class="tablewrap"><table class="ds-table">
      <thead><tr><th>#</th><th>시나리오</th><th>판</th><th>시작</th><th>종료</th><th>제출 시도</th><th>상태</th><th>채점 결과</th><th></th></tr></thead>
      <tbody><tr v-for="h in data.history" :key="h.run_id">
        <td class="mono">{{ h.run_id }}<span v-if="h.retry_of" class="muted small"> ← #{{ h.retry_of }}</span> <span v-if="h.testMode" class="ds-badge wait">시험 모드</span></td><td><span class="mono">{{ h.code }}</span> {{ h.title }}</td><td class="mono">v{{ h.version_no }}</td>
        <td class="small">{{ fmtDate(h.started_at) }}</td><td class="small">{{ h.ended_at ? fmtDate(h.ended_at) : '-' }}</td><td>{{ h.attempts }}</td>
        <td><StatusBadge :value="!h.ended_at ? 'in_progress' : h.end_kind === 'aborted' ? 'aborted' : h.display_status" /></td>
        <td><router-link v-for="g in (h.grading_ids ?? '').split(',').filter(Boolean)" :key="g" :to="`/gradings/${g}`" class="ds-btn sm quiet">결과 #{{ g }}</router-link></td>
        <td><router-link v-if="!h.ended_at" :to="`/practice/${h.run_id}`" class="ds-btn sm">이어하기</router-link>
          <button v-else-if="h.end_kind === 'finish' && scen(h.scenario_id) && !scen(h.scenario_id)!.active_run" class="ds-btn sm" @click="start(scen(h.scenario_id)!, { retryOf: h.run_id })">재실습</button></td>
      </tr><tr v-if="!data.history.length"><td colspan="9" class="empty">실습 이력이 없습니다</td></tr></tbody>
    </table></div>
  </div>
</template>
