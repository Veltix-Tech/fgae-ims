import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { financeDashboardCopy } from '../src/features/finance/dashboardCopy'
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
    if (width === 360 || width === 1440) {
      await page.screenshot({ path: `docs/screenshots/${name}-${width}.png`, fullPage: true, animations: 'disabled' })
    }
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`FIN-DASH-01 stays accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = financeDashboardCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'finance.officer@example.test', locale)
    await page.goto('/finance/dashboard')
    await expect(page.locator('#finance-dashboard-heading')).toHaveText(c.title)
    await expect(page.locator('#finance-queue-heading')).toHaveText(c.queueHeading)
    await responsive(page, `finance-dashboard-${locale}`)

    // Verify Excel & CSV toolbar buttons don't overlap, have uniform height, and queue table has no clipping at 1440px
    const [excelBox, csvBox] = await Promise.all([
      page.getByRole('button', { name: c.exportExcel, exact: true }).boundingBox(),
      page.getByRole('button', { name: c.exportCsv, exact: true }).boundingBox(),
    ])
    expect(excelBox && csvBox && Math.abs(excelBox.height - csvBox.height) <= 1).toBe(true)
    const tableOverflow = await page.locator('.finance-table-wrap').evaluate(el => el.scrollWidth > el.clientWidth + 1)
    expect(tableOverflow).toBe(false)
  })
}

test('FIN-DASH-01 enforces role access, exports Excel & CSV, approves forwarded allowance, and rejects with reason', async ({ page }) => {
  test.setTimeout(180000)
  const c = financeDashboardCopy.en

  // Denied for Volunteer
  await login(page, 'volunteer@example.test')
  await page.goto('/finance/dashboard')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Read-only for HR
  await login(page, 'hr@example.test')
  await page.goto('/finance/dashboard')
  await expect(page.getByText(c.readOnlyNotice)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: 'docs/screenshots/finance-dashboard-hr-en-1440.png', fullPage: true, animations: 'disabled' })

  // Finance Officer: export Excel + CSV, approve, reject with inline validation
  await login(page, 'finance.officer@example.test')
  await page.goto('/finance/dashboard')

  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: c.exportCsv, exact: true }).click(),
  ])
  expect(csvDownload.suggestedFilename()).toMatch(/^fgae-finance-dashboard-.*-en\.csv$/)

  const [xlsxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: c.exportExcel, exact: true }).click(),
  ])
  expect(xlsxDownload.suggestedFilename()).toMatch(/^fgae-finance-dashboard-.*-en\.xlsx$/)
  const xStream = await xlsxDownload.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of xStream!) chunks.push(chunk as Buffer)
  const buf = Buffer.concat(chunks)
  expect(buf[0]).toBe(0x50)
  expect(buf[1]).toBe(0x4b)

  // Approve Community outreach allowance 2 (synthetic-allowance-1)
  const firstRow = page.locator('table tbody tr', { hasText: 'Community outreach allowance 2' })
  await firstRow.getByRole('button', { name: c.approveButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedApprove)

  // Shortcut pills navigate with back-to-dashboard link
  await page.locator('.finance-shortcuts').getByRole('link', { name: c.linkBudgets, exact: true }).click()
  await expect(page).toHaveURL(/\/budgets\?origin=finance-dashboard$/)
  await page.getByRole('link', { name: en.backToFinanceDashboard, exact: true }).click()
  await expect(page).toHaveURL(/\/finance\/dashboard$/)

  await page.locator('.finance-shortcuts').getByRole('link', { name: c.linkReports, exact: true }).click()
  await expect(page).toHaveURL(/\/reports\?origin=finance-dashboard$/)
  await page.getByRole('link', { name: en.backToFinanceDashboard, exact: true }).click()
  await expect(page).toHaveURL(/\/finance\/dashboard$/)

  // Self-requested allowance has disabled Approve button; Reject opens inline form
  const selfRow = page.locator('table tbody tr', { hasText: 'Self-requested allowance check' })
  await expect(selfRow.getByRole('button', { name: c.approveButton, exact: true })).toBeDisabled()
  await selfRow.getByRole('button', { name: c.rejectButton, exact: true }).click()
  await page.locator('#fin-reject-reason').fill('no')
  await page.getByRole('button', { name: c.confirmRejectButton, exact: true }).click()
  await expect(page.locator('#fin-reject-error')).toHaveText(c.rejectReasonInvalid)
  await page.locator('#fin-reject-reason').fill('Missing signed outreach attendance register.')
  await page.getByRole('button', { name: c.confirmRejectButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedReject)
})

test('live finance dashboard adapter calls origin/Dev endpoints without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/api/finance/allowances/dashboard', r => r.fulfill({
    json: {
      success: true,
      data: { totalRequests: 1, currencies: [{ currency: 'ETB', requestCount: 1, totalRequestedAmount: 250, approvedAmount: 0, statusCounts: { SUBMITTED: 0, SUPERVISOR_REJECTED: 0, FORWARDED_TO_FINANCE: 1, FINANCE_APPROVED: 0, FINANCE_REJECTED: 0 } }] },
    },
  }))
  await page.route('**/api/finance/payments/dashboard', r => r.fulfill({
    json: {
      success: true,
      data: { totalPayments: 2, currencies: [{ currency: 'ETB', totalPayments: 2, verifiedAmount: 300, statusCounts: { PENDING: 1, PROCESSING: 0, VERIFIED: 1, FAILED: 0, EXPIRED: 0, UNKNOWN: 0 } }] },
    },
  }))
  await page.route('**/api/finance/allowances/finance-queue', r => r.fulfill({
    json: {
      success: true,
      data: { items: [{ id: 'live-allow-1', volunteerId: 'v1', amount: 250, currency: 'ETB', reason: 'Live per-diem request', status: 'FORWARDED_TO_FINANCE', submittedAt: '2026-12-22T09:00:00Z' }] },
    },
  }))

  await page.goto('http://127.0.0.1:5174/finance/dashboard')
  await expect(page.getByText('Live per-diem request')).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
