import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { evaluationsCopy } from '../src/features/evaluations/copy'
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
  test(`TPROG-02, EVAL-01, and EVAL-02 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = evaluationsCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'volunteer@example.test', locale)
    await page.goto('/task-progress/my')
    await expect(page.locator('#my-task-progress-heading')).toHaveText(c.myProgressTitle)
    await responsive(page, `my-task-progress-${locale}`)

    await login(page, 'field.supervisor@example.test', locale)
    await page.goto('/performance-evaluations')
    await expect(page.locator('#evaluations-heading')).toHaveText(c.evaluationsTitle)
    await responsive(page, `evaluations-${locale}`)

    await page.goto('/task-assignments/synthetic-tassign-1/evaluations')
    await expect(page.locator('#eval-submit-heading')).toContainText(c.submitEvalTitle)
    await responsive(page, `eval-submit-${locale}`)
  })
}

test('TPROG-02, EVAL-01, and EVAL-02 enforce permissions and support revised evaluation submission', async ({ page }) => {
  test.setTimeout(180000)
  const c = evaluationsCopy.en

  // Denied checks
  await login(page, 'hr@example.test')
  await page.goto('/performance-evaluations')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/task-progress/my')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Field Supervisor toolbar clearance + uniform button check + revised evaluation submission
  await login(page, 'field.supervisor@example.test')
  await page.goto('/performance-evaluations')
  await page.setViewportSize({ width: 1440, height: 900 })
  const gap = await page.evaluate(() => {
    const btn = document.querySelector('#evals-refresh')!.getBoundingClientRect()
    const metrics = document.querySelector('.supervised-task-metrics')!.getBoundingClientRect()
    return metrics.top - btn.bottom
  })
  expect(gap).toBeGreaterThanOrEqual(12)

  await page.goto('/task-assignments/synthetic-tassign-1/evaluations')
  await page.locator('#eval-rating-9').check()
  await page.locator('#eval-feedback').fill('short')
  await page.getByRole('button', { name: c.submitRevisedButton, exact: true }).click()
  await expect(page.locator('#eval-feedback')).toHaveAttribute('aria-invalid', 'true')
  await page.locator('#eval-feedback').fill('Revised evaluation including final household count summary and follow-up.')
  await page.getByRole('button', { name: c.submitRevisedButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(c.savedEval)
  await expect(page.getByText('v2 · 9 / 10')).toBeVisible()
})

test('live evaluation adapters send fetch requests without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const evalRecord = {
    id: 'live-eval-1',
    taskAssignmentId: 'live-ta-1',
    taskTitle: 'Live Evaluated Task',
    projectId: 'live-proj-1',
    projectName: 'Live Project',
    departmentName: 'Health',
    volunteerId: 'live-vol-1',
    volunteerName: 'Live Volunteer',
    supervisorId: admin.id,
    supervisorName: admin.display_name,
    status: 'PENDING_CONFIRMATION',
    currentVersion: 1,
    overallRating: 9,
    feedback: 'Excellent outreach execution and documentation.',
    strengths: null,
    areasForImprovement: null,
    confirmedByName: null,
    confirmedAt: null,
    submittedAt: '2026-12-22T09:00:00Z',
    updatedAt: '2026-12-22T09:00:00Z',
    versions: [],
    reviews: [],
  }
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/api/v1/task-progress/my', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: { success: true, data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', submissions: [] } },
    })
  })
  await page.route('**/api/v1/performance-evaluations', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: { success: true, data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', isOwnOnly: false, records: [evalRecord] } },
    })
  })

  await page.goto('http://127.0.0.1:5174/task-progress/my')
  await expect(page.getByText(evaluationsCopy.en.noMyProgress)).toBeVisible({ timeout: 15000 })
  await page.goto('http://127.0.0.1:5174/performance-evaluations')
  await expect(page.getByRole('link', { name: 'Live Evaluated Task' })).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
