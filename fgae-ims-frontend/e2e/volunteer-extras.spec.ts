import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { volunteerExtrasCopy } from '../src/features/volunteers/extrasCopy'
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
  const tableOverflow = await page.locator('.finance-table-wrap').evaluate(el => el.scrollWidth > el.clientWidth + 1)
  expect(tableOverflow).toBe(false)
}

for (const locale of ['en', 'am'] as const) {
  test(`Batch 6 pages stay accessible, responsive, and obey Hick's Law (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = volunteerExtrasCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    // 1. VOL-ALLOW-01 (/allowances/my)
    await login(page, 'volunteer@example.test', locale)
    await page.goto('/allowances/my')
    await expect(page.locator('#my-allowances-heading')).toHaveText(c.myAllowTitle)
    await responsive(page, `my-allowances-${locale}`)
    // Only nav-finance should be open on desktop
    await expect(page.locator('button[aria-controls="nav-finance-panel"]')).toHaveAttribute('aria-expanded', 'true')
    const otherExpandedAllow = await page.locator('.workspace-sidebar button[aria-expanded="true"]').count()
    expect(otherExpandedAllow).toBe(1)

    // 2. VOL-PROJ-01 (/volunteer-project-requests)
    await login(page, 'field.supervisor@example.test', locale)
    await page.goto('/volunteer-project-requests')
    await expect(page.locator('#proj-req-heading')).toHaveText(c.projReqTitle)
    await responsive(page, `project-requests-${locale}`)
    await expect(page.locator('button[aria-controls="nav-review-panel"]')).toHaveAttribute('aria-expanded', 'true')
    expect(await page.locator('.workspace-sidebar button[aria-expanded="true"]').count()).toBe(1)

    // 3. VOL-PROF-01 (/volunteer-profiles)
    await page.goto('/volunteer-profiles')
    await expect(page.locator('#vol-profiles-heading')).toHaveText(c.profilesTitle)
    await responsive(page, `volunteer-profiles-${locale}`)
    await expect(page.locator('button[aria-controls="nav-review-panel"]')).toHaveAttribute('aria-expanded', 'true')
    expect(await page.locator('.workspace-sidebar button[aria-expanded="true"]').count()).toBe(1)
  })
}

test('Batch 6 interactive flows and role denials work end-to-end', async ({ page }) => {
  test.setTimeout(180000)
  const c = volunteerExtrasCopy.en

  // Finance Officer is denied on all 3 pages
  await login(page, 'finance.officer@example.test')
  for (const path of ['/allowances/my', '/volunteer-project-requests', '/volunteer-profiles']) {
    await page.goto(path)
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  }

  // Volunteer submits allowance and expands history
  await login(page, 'volunteer@example.test')
  await page.goto('/allowances/my')
  const histBtn = page.locator('table tbody tr').first().getByRole('button', { name: /History/i })
  await histBtn.click()
  await expect(page.getByText('Confirmed field attendance register')).toBeVisible()
  await page.getByRole('button', { name: c.newRequestButton, exact: true }).click()
  await page.locator('#my-allow-assignment').click()
  await page.locator('#my-allow-assignment-options .accordion-option').nth(1).click()
  await page.locator('#my-allow-amount').fill('225')
  await page.locator('#my-allow-reason').fill('Transport support for community follow-up.')
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedSubmit)

  // Field Supervisor approves and rejects project requests using custom DatePicker
  await login(page, 'field.supervisor@example.test')
  await page.goto('/volunteer-project-requests')
  const req1 = page.locator('table tbody tr', { hasText: 'Demo 8' }).first()
  await req1.getByRole('button', { name: c.approveButton, exact: true }).click()
  await page.locator('#req-approve-start').locator('..').getByRole('button', { name: /Open calendar/i }).click()
  await page.getByRole('button', { name: /^Today$/i }).click()
  await page.getByRole('button', { name: c.confirmApprove, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedApproveReq)

  const req2 = page.locator('table tbody tr', { hasText: 'Selam Bekele' })
  await req2.getByRole('button', { name: c.rejectButton, exact: true }).click()
  await page.locator('#req-reject-reason').fill('All slots allocated for this cycle.')
  await page.getByRole('button', { name: c.confirmReject, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedRejectReq)

  // Volunteer Profiles: toggle unassigned only and open details
  await page.goto('/volunteer-profiles')
  await page.getByRole('button', { name: c.unassignedTab, exact: true }).click()
  await expect(page.getByText('Selam Bekele')).toBeVisible()
  await expect(page.getByText('Dawit Tadesse')).toBeVisible()
  await page.locator('table tbody tr', { hasText: 'Selam Bekele' }).getByRole('button', { name: c.detailsButton, exact: true }).click()
  await expect(page.getByText(c.noDeployments)).toBeVisible()
})

test('live volunteer extras adapter calls PR #31 endpoints without synthetic storage', async ({ page }) => {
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
  await page.route('**/api/volunteers/me/allowances/assignments', r => r.fulfill({
    json: { success: true, data: { items: [{ id: 'va-1', startDate: '2026-12-01', project: { name: 'Live Project' }, branch: { name: 'Live Branch', code: 'LB' } }] } },
  }))
  await page.route('**/api/volunteers/me/allowances', r => r.fulfill({
    json: { success: true, data: { items: [{ id: 'ma-1', volunteerAssignmentId: 'va-1', amount: 180, currency: 'ETB', reason: 'Live allowance entry', status: 'SUBMITTED', submittedAt: '2026-12-22T09:00:00Z', reviews: [] }] } },
  }))
  await page.route('**/api/volunteer-project-requests*', r => r.fulfill({
    json: { success: true, data: { items: [{ id: 'pr-1', status: 'PENDING', project: { id: 'p1', name: 'Live Project' }, volunteer: { id: 'v1', fullName: 'Live Volunteer', email: 'lv@example.org' }, departmentName: 'Outreach', requestedAt: '2026-12-22T09:00:00Z' }] } },
  }))
  await page.route('**/api/volunteers/profiles*', r => r.fulfill({
    json: { success: true, data: { items: [{ id: 'vp-1', fullName: 'Live Profile', email: 'lp@example.org', phone: '+251900000001', departmentId: 'd1', departmentName: 'Outreach', skills: ['Counseling'], status: 'ACTIVE', activeAssignmentCount: 0, assignments: [] }] } },
  }))

  await page.goto('http://127.0.0.1:5174/allowances/my')
  await expect(page.getByText('Live allowance entry')).toBeVisible({ timeout: 15000 })
  await page.goto('http://127.0.0.1:5174/volunteer-project-requests')
  await expect(page.getByText('Live Volunteer')).toBeVisible({ timeout: 15000 })
  await page.goto('http://127.0.0.1:5174/volunteer-profiles')
  await expect(page.getByText('Live Profile')).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
