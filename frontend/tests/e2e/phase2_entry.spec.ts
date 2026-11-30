// E2-01 (T048): 첫 화면 시작 버튼 → 로그인 창, 초점 이동·복귀. 펼치기 전 내부 용어 없음 (FR-291~294, R2-9)
import { expect, test } from '@playwright/test'

test('시작 버튼이 로그인 창을 열고, 닫으면 초점이 버튼으로 돌아온다', async ({ page }) => {
  await page.goto('/')
  const start = page.getByTestId('start-login')
  await start.click()
  const dlg = page.getByRole('dialog', { name: /사내 계정/ })
  await expect(dlg).toBeVisible()
  await expect(page.locator('#lg-t')).toBeFocused()
  await dlg.getByRole('button', { name: '닫기' }).click()
  await expect(dlg).toBeHidden()
  await expect(start).toBeFocused()
})

test('로그인 전 첫 화면: 무엇을 연습하나요 → 어떻게 시작하나요, 내부 용어는 접혀 있다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '어떻게 시작하나요' })).toBeVisible()
  await expect(page.locator('.card').first()).toBeVisible()
  const h2 = await page.locator('main h2').allInnerTexts()
  expect(h2.indexOf('무엇을 연습하나요')).toBeGreaterThanOrEqual(0)
  expect(h2.indexOf('무엇을 연습하나요')).toBeLessThan(h2.indexOf('어떻게 시작하나요'))
  const visible = await page.locator('main').evaluate((m) => {
    const walker = document.createTreeWalker(m, NodeFilter.SHOW_TEXT)
    let t = ''
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { const el = n.parentElement!; if (el.closest('details:not([open])') && !el.closest('summary')) continue; if (el.offsetParent !== null) t += n.textContent + ' ' }
    return t
  })
  expect(visible).not.toMatch(/\bG[0-9]\b|G0~G9|\bUC[0-9]|FR-0|RBAC/)
  await expect(page.locator('.card .reason').first()).toBeVisible() // 잠금 사유는 접지 않는다
  await page.getByTestId('more-details').locator('summary').click()
  await expect(page.getByTestId('more-details').getByRole('heading', { name: /역할별 권한/ })).toBeVisible()
})
