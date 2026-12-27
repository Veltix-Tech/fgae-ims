import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { paymentCopy, paymentReturnCopy } from '../src/features/finance/copy'
import { reportCopy } from '../src/features/reports/copy'
import { notificationCopy } from '../src/features/notifications/copy'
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
    await page.screenshot({ path: `docs/screenshots/${name}-${width}.png`, fullPage: true, animations: 'disabled' })
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`PAY-04, REPORT-01, and NOTICE-01 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const pr = paymentReturnCopy[locale]
    const rc = reportCopy[locale]
    const nc = notificationCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)

    await page.goto('/payments/return?paymentId=synthetic-collection-0&status=SUCCESSFUL')
    await expect(page.locator('#payments-heading')).toHaveText(pr.title)
    await expect(page.getByRole('heading', { name: pr.untrustedTitle, exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: paymentCopy[locale].pendingHeading, exact: true })).toBeVisible()
    await responsive(page, `payment-return-${locale}`)

    await page.goto('/reports')
    await expect(page.locator('#reports-heading')).toHaveText(rc.title)
    const linkStyle = await page.locator('.reports-table .activity-title-link').first().evaluate(el => {
      const s = getComputedStyle(el)
      return { color: s.color, decoration: s.textDecorationLine }
    })
    expect(linkStyle.color).not.toBe('rgb(0, 0, 238)')
    expect(linkStyle.decoration).toBe('none')
    await responsive(page, `reports-${locale}`)

    await page.goto('/notifications')
    await expect(page.locator('#notifications-heading')).toHaveText(nc.title)
    await responsive(page, `notifications-${locale}`)
  })
}

test('PAY-04 ignores fake URL status, REPORT-01 downloads UTF-8 BOM CSV with empty denominator check, and NOTICE-01 persists read state', async ({ page }) => {
  test.setTimeout(180000)
  const pr = paymentReturnCopy.en
  const rc = reportCopy.en
  const nc = notificationCopy.en

  // Volunteer cannot access /reports
  await login(page, 'volunteer@example.test')
  await page.goto('/reports')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // PAY-04 ignores ?status=SUCCESSFUL and verifies authoritatively
  await page.goto('/payments/return?paymentId=synthetic-collection-0&status=SUCCESSFUL')
  await expect(page.getByRole('heading', { name: pr.untrustedTitle, exact: true })).toBeVisible()
  await expect(page.locator('#payment-receipt-heading')).toHaveCount(0)
  await page.getByRole('button', { name: paymentCopy.en.checkStatusButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: paymentCopy.en.receiptHeading, exact: true })).toBeVisible()

  // NOTICE-01 persists read state across reload
  await page.goto('/notifications')
  await expect(page.locator('#notifications-heading')).toHaveText(nc.title)
  const markBtn = page.getByRole('button', { name: nc.markRead, exact: true }).first()
  await markBtn.click()
  const unreadAfterSingle = await page.locator('.notice-item.is-unread').count()
  await page.reload()
  expect(await page.locator('.notice-item.is-unread').count()).toBe(unreadAfterSingle)
  await page.getByRole('button', { name: nc.markAllRead, exact: true }).click()
  await expect(page.locator('.notice-item.is-unread')).toHaveCount(0)

  // REPORT-01 CSV + Excel download + empty-denominator check
  await login(page, 'super.admin@example.test')
  await page.goto('/reports')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: rc.exportCsv, exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^fgae-report-.*-en\.csv$/)
  const stream = await download.createReadStream()
  let content = ''
  for await (const chunk of stream!) content += chunk.toString('utf8')
  expect(content.startsWith('\uFEFF')).toBe(true)
  expect(content).toContain('Africa/Addis_Ababa')
  expect(content).toContain('ETB')

  const [xlsxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: rc.exportExcel, exact: true }).click(),
  ])
  expect(xlsxDownload.suggestedFilename()).toMatch(/^fgae-report-.*-en\.xlsx$/)
  const xStream = await xlsxDownload.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of xStream!) chunks.push(chunk as Buffer)
  const xlsxBuf = Buffer.concat(chunks)
  expect(xlsxBuf[0]).toBe(0x50)
  expect(xlsxBuf[1]).toBe(0x4b)
  expect(xlsxBuf[2]).toBe(0x03)
  expect(xlsxBuf[3]).toBe(0x04)

  await page.goto('/reports?from=2030-01-01&to=2030-01-31')
  await expect(page.getByText(rc.attendanceEmptyDenominator)).toBeVisible()
})

test('live reports and notifications adapters load and mark read with zero synthetic storage', async ({ page }) => {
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
  await page.route('**/reports*', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          timezone: 'Africa/Addis_Ababa',
          currency: 'ETB',
          filters: { from: '', to: '', area: '', branch: '', facility: '', project: '', status: '' },
          options: { areas: [], branches: [], facilities: [], projects: [] },
          metrics: {
            activeVolunteers: 5,
            applicationsAwaitingReview: 2,
            activeAssignments: 4,
            attendancePending: 0,
            attendanceVerified: 0,
            attendanceRejected: 0,
            attendanceTotal: 0,
            attendanceApprovalRate: null,
            pendingAllowances: 1,
            confirmedCollectionsMinor: 15000,
            confirmedPayoutsMinor: 20000,
          },
          budgets: [],
          rows: [],
        },
      },
    })
  })
  await page.route('**/notifications', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          unreadCount: 1,
          items: [{
            id: 'live-notice-1',
            category: 'PAYMENT',
            kind: 'PAYMENT_CONFIRMED',
            params: { title: 'Annual dues', status: 'SUCCESSFUL', amountMinor: 15000, reference: 'RCT-LIVE-1' },
            createdAt: '2026-12-20T09:00:00Z',
            read: false,
            href: '/payments/live-pay-1',
          }],
        },
      },
    })
  })
  await page.route('**/notifications/live-notice-1/read', r => r.fulfill({
    json: { success: true, data: { unreadCount: 0, readIds: ['live-notice-1'] } },
  }))

  await page.goto('http://127.0.0.1:5174/reports')
  await expect(page.locator('#reports-heading')).toHaveText(reportCopy.en.title)
  await expect(page.getByText(reportCopy.en.attendanceEmptyDenominator)).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/notifications')
  await page.getByRole('button', { name: notificationCopy.en.markRead, exact: true }).click()
  await expect(page.locator('.notice-item.is-unread')).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
