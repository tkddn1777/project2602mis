// 2차 T005: e2e 설정. BASE_URL 로 대상(로컬 시험 스택, 9514, https://p14.sumzip.com)을 고른다.
// 브라우저는 설치된 Playwright 캐시를 쓰고, 버전이 맞지 않으면 PW_CHROMIUM 으로 실행 파일을 지정한다.
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:9514',
    locale: 'ko-KR',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}
  }
})
