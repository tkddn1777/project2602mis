// T037: 관리자 포함 어떤 역할로도 게이트 해제·강제 게시·강제 수료 경로가 없음을 라우트 목록으로 단언한다 (원칙 II, FR-043)
import { describe, expect, it } from 'vitest'
import { MODULE_ROUTERS } from '../../src/app.js'
import { MATRIX, PERMISSIONS } from '../../src/platform/rbac.js'

type Layer = { route?: { path: string; methods: Record<string, boolean> } }
const routes = Object.values(MODULE_ROUTERS).flatMap((r) => (r as unknown as { stack: Layer[] }).stack)
  .filter((l) => l.route).map((l) => `${Object.keys(l.route!.methods)[0]!.toUpperCase()} ${l.route!.path}`)

describe('게이트 해제·강제 경로 없음', () => {
  it('라우트가 등록되어 있다', () => expect(routes.length).toBeGreaterThan(50))
  it.each(['clear', 'release', 'unblock', 'override', 'force', 'bypass', 'skip'])('경로에 "%s" 가 없다', (w) => {
    expect(routes.filter((r) => r.toLowerCase().includes(w))).toEqual([])
  })
  it('게이트 이벤트를 직접 수정·삭제하는 경로가 없다', () => {
    expect(routes.filter((r) => /^(PUT|PATCH|DELETE) .*gate/.test(r))).toEqual([])
  })
  it('권한 표에 강제 승인·해제 권한이 없다', () => {
    expect(PERMISSIONS.filter((p) => /force|clear|override|release/.test(p))).toEqual([])
  })
  it('관리자는 점수 확정·역할 부여·보안성 검토 기록 권한이 없다', () => {
    for (const p of ['expert.queue', 'role.grant', 'infosec.record', 'scenario.author', 'completion.manage'] as const) expect(MATRIX.admin).not.toContain(p)
  })
  it('역할 부여는 IT 담당자만, 보안성 검토 기록은 보안 담당자만', () => {
    expect(Object.entries(MATRIX).filter(([, ps]) => ps.includes('role.grant')).map(([r]) => r)).toEqual(['it'])
    expect(Object.entries(MATRIX).filter(([, ps]) => ps.includes('infosec.record')).map(([r]) => r)).toEqual(['security'])
  })
})
