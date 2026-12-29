import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { payoutCopy } from '../src/features/finance/copy'
import { en } from '../src/i18n/locales/en/auth'
import { am } from '../src/i18n/locales/am/auth'

async function login(page: Page, email: string, locale: 'en' | 'am' = 'en') {
  const t = locale === 'en' ? en : am
  await page.goto('/sign-in')
  await expect(page.locator('#email').or(page.getByRole('button', { name: t.signOut, exact: true }))).toBeVisible()
  if (await page.getByRole('button', { name: t.signOut, exact: true }).isVisible()) {
    await page.getByRole('button', { name: t.signOut, exact: true }).click()
  }
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('Demo-only-2026!')
  await page.getByRole('button', { name: t.signIn, exact: true }).click()
  await expect(page.getByRole('heading', { name: t.signedIn })).toBeVisible()
}

async function expectNoButtonOverlap(page: Page, selector: string) {
  const boxes = await page.locator(selector).evaluateAll(els =>
    els.map(el => el.getBoundingClientRect()).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })),
  )
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      const horizGap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
      const vertGap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
      expect(Math.max(horizGap, vertGap)).toBeGreaterThanOrEqual(8)
    }
  }
}

async function responsive(page: Page, name: string) {
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
          .map(a => a.finished.catch(() => {})),
      )
    })
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations,
    ).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `docs/screenshots/${name}-${width}.png`, fullPage: true, animations: 'disabled' })
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`PAYOUT-01 and PAYOUT-02 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = payoutCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'finance.officer@example.test', locale)
    await page.goto('/payouts')
    await expect(page.locator('#payouts-heading')).toHaveText(c.title)
    const linkStyle = await page.locator('.payouts-table .activity-title-link').first().evaluate(el => {
      const s = getComputedStyle(el)
      return { color: s.color, decoration: s.textDecorationLine }
    })
    expect(linkStyle.color).not.toBe('rgb(0, 0, 238)')
    expect(linkStyle.decoration).toBe('none')
    await responsive(page, `payouts-${locale}`)

    await page.goto('/payouts/synthetic-allowance-2')
    await expect(page.locator('#payouts-heading')).toHaveText(c.detailTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.activity-detail-actions > a, .activity-detail-actions > button')
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `payout-detail-${locale}`)

    await page.goto('/payouts/synthetic-allowance-3')
    await expect(page.getByRole('heading', { name: c.reconcileHeading, exact: true })).toBeVisible()
    await page.screenshot({ path: `docs/screenshots/payout-processing-${locale}-1440.png`, fullPage: true, animations: 'disabled' })
  })
}

test('PAYOUT workflow enforces P06 self-disburse block, denies non-finance roles, reconciles PROCESSING, and disburses APPROVED', async ({ page }) => {
  test.setTimeout(180000)
  const c = payoutCopy.en

  for (const email of ['hr@example.test', 'project.manager@example.test', 'volunteer@example.test']) {
    await login(page, email)
    await page.goto('/payouts')
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  }

  await login(page, 'finance.officer@example.test')

  // Self-approved blocked under P06
  await page.goto('/payouts/synthetic-allowance-own-approval')
  await expect(page.getByRole('heading', { name: c.selfDisburseTitle, exact: true })).toBeVisible()
  await expect(page.locator('#payout-disburse-heading')).toHaveCount(0)

  // Reconcile PROCESSING -> PAID
  await page.goto('/payouts/synthetic-allowance-3')
  await page.getByRole('button', { name: c.reconcileButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDisburseHeading, exact: true })).toBeVisible()
  await page.goto('/payouts/synthetic-allowance-3')
  await expect(page.getByRole('heading', { name: c.paidHeading, exact: true })).toBeVisible()

  // Disburse APPROVED -> PAID and confirm locked against duplicate disbursement
  await page.goto('/payouts/synthetic-allowance-2')
  await page.getByRole('button', { name: c.submitDisburse, exact: true }).click()
  await expect(page.locator('#payout-reference')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#payout-reference')).toBeFocused()
  await page.locator('#payout-channel-MOBILE_MONEY').check()
  await page.locator('#payout-reference').fill('MM-TXN-2026-88')
  await page.getByRole('button', { name: c.submitDisburse, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDisburseHeading, exact: true })).toBeVisible()
  await page.goto('/payouts/synthetic-allowance-2')
  await expect(page.getByRole('heading', { name: c.paidHeading, exact: true })).toBeVisible()
  await expect(page.locator('#payout-disburse-heading')).toHaveCount(0)
})

test('live payouts adapter reuses exact same idempotency key across 503, reload, 409 conflict, and retry without mock fallback', async ({ page }) => {
  const c = payoutCopy.en
  const fin = {
    id: 'live-fin-1',
    display_name: 'Live Finance',
    email: 'live.fin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'FINANCE_OFFICER', scope: { kind: 'branch', id: 'live-branch-a' } }],
  }
  const base = {
    id: 'live-pay-1',
    title: 'Live payout item',
    projectId: 'live-proj-a',
    projectName: 'Live Project A',
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    budgetId: 'live-bud-1',
    budgetCode: 'BUD-1',
    budgetTitle: 'Budget 1',
    volunteerId: 'live-vol-1',
    volunteerName: 'Live Vol',
    approvedBy: 'other-reviewer',
    approvedByName: 'Other Finance',
    amountMinor: 45000,
    currency: 'ETB',
    state: 'APPROVED',
    version: 1,
    updatedAt: '2026-12-20T08:00:00Z',
    canDisburse: true,
    canReconcile: false,
    selfDisburseBlocked: false,
    activeIdempotencyKey: null,
    lastChannel: null,
    lastReference: null,
  }
  let calls = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: fin } }))
  await page.route('**/payouts/live-pay-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: { success: true, data: { ownerId: fin.id, generatedAt: '2026-12-20T09:00:00Z', hasDisburseCapability: true, record: base, attempts: [] } },
    })
  })
  await page.route('**/payouts/live-pay-1/disburse', r => {
    calls++
    keys.push(r.request().headers()['idempotency-key']!)
    if (calls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    if (calls === 2) return r.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          record: { ...base, state: 'PAID', canDisburse: false, version: 2 },
          attempts: [{ id: 'a-1', at: '2026-12-20T09:30:00Z', actorId: fin.id, actorName: fin.display_name, channel: 'BANK_TRANSFER', reference: 'BNK-LIVE-1', status: 'PAID', idempotencySuffix: keys[0]!.slice(-8), reason: 'Confirmed.', overrideByAdmin: false }],
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/payouts/live-pay-1')
  await page.locator('#payout-reference').fill('BNK-LIVE-1')
  await page.getByRole('button', { name: c.submitDisburse, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)

  // Reload preserves retry idempotency key in sessionStorage
  await page.reload()
  await page.locator('#payout-reference').fill('BNK-LIVE-1')
  await page.getByRole('button', { name: c.submitDisburse, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(c.staleConflictNote)
  await page.getByRole('button', { name: c.submitDisburse, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDisburseHeading, exact: true })).toBeVisible()

  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
