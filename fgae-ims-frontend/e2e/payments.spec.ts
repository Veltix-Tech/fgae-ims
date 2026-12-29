import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { paymentCopy } from '../src/features/finance/copy'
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
  test(`PAY-01, PAY-02, and PAY-03 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = paymentCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'volunteer@example.test', locale)
    await page.goto('/payments')
    await expect(page.locator('#payments-heading')).toHaveText(c.title)
    const linkStyle = await page.locator('.payments-table .activity-title-link').first().evaluate(el => {
      const s = getComputedStyle(el)
      return { color: s.color, decoration: s.textDecorationLine }
    })
    expect(linkStyle.color).not.toBe('rgb(0, 0, 238)')
    expect(linkStyle.decoration).toBe('none')
    await responsive(page, `payments-${locale}`)

    await page.goto('/payments/new')
    await expect(page.locator('#payments-heading')).toHaveText(c.createTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `payment-create-${locale}`)

    await page.goto('/payments/synthetic-collection-0')
    await expect(page.getByRole('heading', { name: c.pendingHeading, exact: true })).toBeVisible()
    await expect(page.locator('#payment-receipt-heading')).toHaveCount(0)
    await page.screenshot({ path: `docs/screenshots/payment-pending-${locale}-1440.png`, fullPage: true, animations: 'disabled' })

    await page.goto('/payments/synthetic-collection-1')
    await expect(page.getByRole('heading', { name: c.receiptHeading, exact: true })).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.activity-detail-actions > a, .activity-detail-actions > button')
    await responsive(page, `payment-receipt-${locale}`)
  })
}

test('PAY workflow denies unauthorized roles, keeps finance read-only, creates PENDING only, and verifies receipt', async ({ page }) => {
  test.setTimeout(180000)
  const c = paymentCopy.en

  for (const email of ['hr@example.test', 'area.manager@example.test', 'project.manager@example.test']) {
    await login(page, email)
    await page.goto('/payments')
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  }

  await login(page, 'finance.officer@example.test')
  await page.goto('/payments')
  await expect(page.locator('#payments-heading')).toHaveText(c.title)
  await expect(page.getByRole('link', { name: c.payFees, exact: true })).toHaveCount(0)
  await page.goto('/payments/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await login(page, 'member@example.test')
  await page.goto('/payments/new')
  await expect(page.getByRole('heading', { name: c.provisionalTitle, exact: true })).toBeVisible()
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.locator('#payment-acknowledge')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#payment-acknowledge')).toBeFocused()

  await page.locator('#payment-fee-DEMO-MEM-YOUTH').check()
  await page.locator('#payment-channel-BANK_TRANSFER').check()
  await page.locator('#payment-acknowledge').check()
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedPendingHeading, exact: true })).toBeVisible()

  await page.getByRole('link', { name: c.openPayment, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.pendingHeading, exact: true })).toBeVisible()
  await expect(page.locator('#payment-receipt-heading')).toHaveCount(0)

  await page.getByRole('button', { name: c.checkStatusButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.receiptHeading, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: c.printReceipt, exact: true })).toBeVisible()
  const receipt = await page.locator('.finance-receipt-card strong').first().textContent()
  expect(receipt).toMatch(/^RCT-/)

  await page.reload()
  await expect(page.locator('.finance-receipt-card strong').first()).toHaveText(receipt!)
})

test('live payments adapter keeps Idempotency-Key across 503 retry and verifies receipt without mock storage', async ({ page }) => {
  const c = paymentCopy.en
  const member = {
    id: 'live-mem-1',
    display_name: 'Live Member',
    email: 'live.mem@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'MEMBER', scope: { kind: 'self', id: 'live-mem-1' } }],
  }
  const pending = {
    id: 'live-pay-9',
    title: 'Annual dues',
    feeCode: 'LIVE-MEM-ANNUAL',
    payerId: member.id,
    payerName: member.display_name,
    projectId: 'live-proj',
    projectName: 'Live Project',
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    amountMinor: 15000,
    currency: 'ETB',
    state: 'PENDING',
    channel: 'MOBILE_MONEY',
    providerRef: 'PROV-LIVE-9',
    receiptNumber: null,
    confirmedAt: null,
    version: 1,
    updatedAt: '2026-12-20T09:00:00Z',
    canVerify: true,
  }
  let initCalls = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: member } }))
  await page.route('**/payments/summary', r => r.fulfill({
    json: {
      success: true,
      data: {
        ownerId: member.id,
        generatedAt: '2026-12-20T09:00:00Z',
        provisional: true,
        branchId: 'live-branch-a',
        branchName: 'Live Branch A',
        fees: [{ code: 'LIVE-MEM-ANNUAL', title: 'Annual dues', description: 'Live item', amountMinor: 15000, currency: 'ETB', provisional: true }],
        channels: ['MOBILE_MONEY', 'BANK_TRANSFER'],
      },
    },
  }))
  await page.route('**/payments', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'POST') {
      initCalls++
      keys.push(r.request().headers()['idempotency-key']!)
      if (initCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      return r.fulfill({ json: { success: true, data: { record: pending, replayed: false } } })
    }
    return r.continue()
  })
  await page.route('**/payments/live-pay-9', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({ json: { success: true, data: { ownerId: member.id, generatedAt: '2026-12-20T09:05:00Z', variant: 'own', record: pending } } })
  })
  await page.route('**/payments/live-pay-9/verify', r => r.fulfill({
    json: {
      success: true,
      data: {
        record: {
          ...pending,
          state: 'SUCCESSFUL',
          receiptNumber: 'RCT-LIVE-009',
          confirmedAt: '2026-12-20T09:06:00Z',
          version: 2,
          canVerify: false,
        },
      },
    },
  }))

  await page.goto('http://127.0.0.1:5174/payments/new')
  await page.locator('#payment-acknowledge').check()
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)

  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedPendingHeading, exact: true })).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[0]).toBe(keys[1])

  await page.getByRole('link', { name: c.openPayment, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.pendingHeading, exact: true })).toBeVisible()
  await page.getByRole('button', { name: c.checkStatusButton, exact: true }).click()
  await expect(page.locator('.finance-receipt-card strong').first()).toHaveText('RCT-LIVE-009')
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
