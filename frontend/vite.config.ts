import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

// 프런트엔드 9514, 백엔드 9534. 호스트 nginx 가 p14.sumzip.com 을 이 PC 의 9514 로 넘기므로
// /api/v1 은 여기서 백엔드로 프록시한다. 포트와 호스트는 루트 .env 에서 읽는다.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '')
  const fe = Number(env.FRONTEND_PORT || 9514)
  const be = Number(env.BACKEND_PORT || 9534)
  const host = env.PUBLIC_HOST || 'p14.sumzip.com'
  const proxy = { '/api/v1': { target: `http://127.0.0.1:${be}`, changeOrigin: true } }
  return {
    plugins: [vue()],
    server: { port: fe, strictPort: true, host: true, allowedHosts: [host, 'localhost', '192.168.0.19'], proxy },
    preview: { port: fe, strictPort: true, host: true, allowedHosts: [host, 'localhost', '192.168.0.19'], proxy }
  }
})
