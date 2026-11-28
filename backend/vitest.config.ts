import { defineConfig } from 'vitest/config'
import { existsSync } from 'node:fs'
// 루트 .env 를 읽어 설정 필수 값(원칙 IV)을 채운다. 비밀 값은 저장소에 없다.
if (existsSync('../.env')) process.loadEnvFile('../.env')
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 20000 } })
