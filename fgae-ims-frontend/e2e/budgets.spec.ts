import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { budgetCopy } from '../src/features/finance/copy'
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
  test(`BUDGET-01 stays accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = budgetCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)
    await page.goto('/budgets')
    await expect(page.locator('#budgets-heading')).toHaveText(c.title)
    await expect(page.locator('.budgets-table tbody tr')).toHaveCount(2)
    // No dead links to unbuilt BUDGET-02..04 routes
    expect(await page.locator('a[href^="/budgets/"]').count()).toBe(0)
    await responsive(page, `budgets-${locale}`)
  })
}

test('BUDGET-01 enforces project/finance scope isolation, role denial, and URL-persisted filters', async ({ page }) => {
  test.setTimeout(180000)
  const c = budgetCopy.en

  // Super Admin filters by branch/search and verifies URL persistence
  await login(page, 'super.admin@example.test')
  await page.goto('/budgets')
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(2)
  await page.locator('#budgets-search').fill('BUD-DEMO-A')
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page).toHaveURL(/q=BUD-DEMO-A/)
  await page.reload()
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)

  // Project Manager sees only assigned project budget (read-only)
  await login(page, 'project.manager@example.test')
  await page.goto('/budgets')
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.budgets-table tbody')).toContainText('BUD-DEMO-A')
  await expect(page.locator('.budgets-table tbody')).not.toContainText('BUD-DEMO-B')
  await expect(page.locator('.budgets-table tbody')).toContainText('2,500.00')
  await expect(page.getByText(c.readOnlyNote).first()).toBeVisible()

  // Finance Officer sees only scoped branch budget
  await login(page, 'finance.officer@example.test')
  await page.goto('/budgets')
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.budgets-table tbody')).toContainText('BUD-DEMO-A')

  // Unauthorized role denied
  await login(page, 'hr@example.test')
  await page.goto('/budgets')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
})

test('live budgets adapter retries GET /budgets after 503 and renders service availability verbatim without mock fallback', async ({ page }) => {
  const actor = {
    id: 'live-pm-1',
    display_name: 'Live PM',
    email: 'live.pm@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'PROJECT_MANAGER', scope: { kind: 'project', id: 'live-proj-a' } }],
  }
  let calls = 0
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/budgets', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    calls++
    if (calls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          canWrite: false,
          totals: {
            count: 1,
            allocatedMinor: 500000,
            committedMinor: 100000,
            availableMinor: 99900,
          },
          projects: [{ id: 'live-proj-a', name: 'Live Project A' }],
          branches: [{ id: 'live-branch-a', name: 'Live Branch A' }],
          records: [{
            id: 'live-bud-1',
            code: 'BUD-LIVE-1',
            title: 'Outreach reserve',
            projectId: 'live-proj-a',
            projectName: 'Live Project A',
            branchId: 'live-branch-a',
            branchName: 'Live Branch A',
            areaId: 'live-area-a',
            areaName: 'Live Area A',
            allocatedMinor: 500000,
            committedMinor: 100000,
            availableMinor: 99900,
            currency: 'ETB',
            status: 'ACTIVE',
            fiscalYear: '2026',
            notes: 'Adjusted by service.',
            version: 1,
            updatedAt: '2026-12-20T08:00:00Z',
          }],
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/budgets')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.finance-available')).toContainText('999.00')
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
