// Express 조립: /api/v1 라우팅, 값 비기록 로거, 오류 처리기, 모듈 라우터 등록 (T024)
import 'express-async-errors'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { config } from './platform/config.js'
import { db, pool } from './platform/db.js'
import { errorHandler } from './platform/errors.js'
import { requestLog } from './platform/logger.js'
import { loadAuth } from './platform/session.js'
import { identity } from './modules/m01-identity/identity.router.js'
import { intake } from './modules/m02-intake/intake.router.js'
import { prechecks } from './modules/m03-prechecks/prechecks.router.js'
import { loading } from './modules/m04-loading/loading.router.js'
import { reference } from './modules/m05-reference/reference.router.js'
import { authoring } from './modules/m06-authoring/authoring.router.js'
import { curriculum } from './modules/m07-curriculum/curriculum.router.js'
import { practice } from './modules/m08-practice/practice.router.js'
import { grading } from './modules/m10-grading/grading.router.js'
import { completion } from './modules/m11-completion/completion.router.js'
import { certificate } from './modules/m12-certificate/certificate.router.js'
import { dashboard } from './modules/m13-evidence/dashboard.router.js'
import { evidence } from './modules/m13-evidence/evidence.router.js'
import { transmissions } from './modules/m14-llm-gateway/transmissions.router.js'
import { scheduleRetention } from './modules/m01-identity/retention.job.js'

export const MODULE_ROUTERS = { identity, intake, prechecks, loading, reference, authoring, curriculum, practice, grading, completion, certificate, dashboard, evidence, transmissions }

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', true)
  app.use(express.json({ limit: config.intakeMaxFileBytes ? Math.max(100_000, config.intakeMaxFileBytes * 2) : '200kb' }))
  app.get('/health', (_req, res) => res.json({ status: 'ok' }))
  app.get('/health/ready', async (_req, res) => {
    try { await db.rows('SELECT 1'); res.json({ status: 'ready', db: 'ok', testAuth: config.testAuth, testLlm: config.testLlm, publicHost: config.publicHost }) }
    catch { res.status(503).json({ status: 'not_ready', db: 'down' }) }
  })
  const api = express.Router()
  api.use(loadAuth)
  api.use(requestLog)
  for (const r of Object.values(MODULE_ROUTERS)) api.use(r)
  app.use('/api/v1', api)
  app.use('/api/v1', (_req, res) => res.status(404).json({ code: 'not_found', message: '없는 경로입니다' }))
  app.use(errorHandler)
  return app
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = createApp().listen(config.port, '0.0.0.0', () => console.log(`backend listening on :${config.port} (testAuth=${config.testAuth}, testLlm=${config.testLlm})`))
  const stop = () => { server.close(() => pool.end().finally(() => process.exit(0))) }
  process.on('SIGTERM', stop); process.on('SIGINT', stop)
  scheduleRetention()
  scheduleRetention()
}
