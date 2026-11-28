// 무동작 로그아웃 (FR-007, T137): 서버 설정 시간을 따르고 만료 1분 전에 닫을 수 없는 글자 안내를 보인다.
// 만료되면 로그아웃하고, 재로그인하면 실습은 마지막 제출 단계부터 이어진다(서버가 제출마다 저장).
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '../stores/session'

export function useIdleTimeout() {
  const s = useSession()
  const router = useRouter()
  const warning = ref(false)
  let last = Date.now()
  let timer: number | undefined
  const bump = () => { last = Date.now(); warning.value = false }
  const evs = ['click', 'keydown', 'mousemove', 'scroll'] as const
  function start() {
    stop()
    if (!s.me) return
    last = Date.now()
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    timer = window.setInterval(async () => {
      if (!s.me) return stop()
      const left = s.me.idleTimeoutMin * 60_000 - (Date.now() - last)
      warning.value = left <= 60_000 && left > 0
      if (left <= 0) { stop(); await s.logout(true); router.push('/') }
    }, 5000)
  }
  function stop() { if (timer) window.clearInterval(timer); timer = undefined; evs.forEach((e) => window.removeEventListener(e, bump)); warning.value = false }
  watch(() => s.me?.userId, () => start(), { immediate: true })
  onBeforeUnmount(stop)
  return { warning }
}
