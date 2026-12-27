import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { taskWorkflowCopy } from '../src/features/tasks/workflowCopy'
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
  test(`TASK-03, TASSIGN-01, and TPROG-01 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = taskWorkflowCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'project.manager@example.test', locale)
    await page.goto('/tasks/synthetic-task-1/supervisors')
    await expect(page.locator('#task-supervisors-heading')).toContainText(c.supervisorsTitle)
    const supGap = await page.evaluate(() => {
      const btn = document.querySelector('#task-sup-refresh')!.getBoundingClientRect()
      const meta = document.querySelector('.supervised-task-meta')!.getBoundingClientRect()
      return meta.top - btn.bottom
    })
    expect(supGap).toBeGreaterThanOrEqual(12)
    await responsive(page, `task-supervisors-${locale}`)

    await login(page, 'field.supervisor@example.test', locale)
    await page.goto('/task-assignments')
    await expect(page.locator('#task-assignments-heading')).toHaveText(c.assignmentsTitle)
    await responsive(page, `task-assignments-${locale}`)

    await page.goto('/task-assignments/synthetic-tassign-1/progress')
    await expect(page.locator('#task-progress-heading')).toContainText(c.progressTitle)
    await responsive(page, `task-progress-${locale}`)
  })
}

test('TASK-03, TASSIGN-01, and TPROG-01 enforce permissions and complete delegation, status, progress, and review workflows', async ({ page }) => {
  test.setTimeout(180000)
  const c = taskWorkflowCopy.en

  // Denied checks
  await login(page, 'finance.officer@example.test')
  await page.goto('/task-assignments')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/tasks/synthetic-task-1/supervisors')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/task-assignments/synthetic-tassign-1/progress')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // PM reassigns/updates supervisor note on TASK-03
  await login(page, 'project.manager@example.test')
  await page.goto('/tasks/synthetic-task-1/supervisors')
  await page.locator('#task-sup-notes').fill('Updated delegation scope for December outreach.')
  await page.getByRole('button', { name: c.reassignButton, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(c.savedSupervisor)
  await expect(page.getByText('Updated delegation scope for December outreach.')).toBeVisible()

  // Volunteer advances status on TASSIGN-01 and submits progress on TPROG-01
  await login(page, 'volunteer@example.test')
  await page.goto('/task-assignments')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('.task-table .finance-row-actions').first()).toBeVisible()
  const rowLayout = await page.evaluate(() => {
    const firstActions = document.querySelector('.task-table .finance-row-actions')!
    const items = [...firstActions.children].map(el => el.getBoundingClientRect())
    const statusPill = document.querySelector('.task-status-cell .facility-status')!.getBoundingClientRect()
    return { items, statusHeight: statusPill.height }
  })
  expect(rowLayout.items.length).toBe(2)
  expect(Math.abs(rowLayout.items[0]!.top - rowLayout.items[1]!.top)).toBeLessThanOrEqual(2)
  expect(rowLayout.items[1]!.left - rowLayout.items[0]!.right).toBeGreaterThanOrEqual(8)
  expect(Math.abs(rowLayout.items[0]!.height - rowLayout.items[1]!.height)).toBeLessThanOrEqual(2)
  expect(rowLayout.statusHeight).toBeLessThanOrEqual(32)
  await page.screenshot({ path: 'docs/screenshots/task-assignments-volunteer-en-1440.png', fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: c.startButton, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(c.savedStatus)

  await page.goto('/task-assignments/synthetic-tassign-1/progress')
  const progGap = await page.evaluate(() => {
    const btn = document.querySelector('#tprog-refresh')!.getBoundingClientRect()
    const meta = document.querySelector('.supervised-task-meta')!.getBoundingClientRect()
    return meta.top - btn.bottom
  })
  expect(progGap).toBeGreaterThanOrEqual(12)
  await page.locator('#tprog-percent').fill('80')
  await page.locator('#tprog-desc').fill('Visited 24 of 30 target households with handouts.')
  await page.getByRole('button', { name: c.submitProgressButton, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(c.savedProgress)
  await expect(page.getByText('Visited 24 of 30 target households with handouts.')).toBeVisible()

  // Field Supervisor requests revision requiring >= 5 char note
  await login(page, 'field.supervisor@example.test')
  await page.goto('/task-assignments/synthetic-tassign-1/progress')
  const firstForm = page.locator('form.supervised-eligible-panel').first()
  await firstForm.locator('input[value="REVISION_REQUESTED"]').check()
  await firstForm.getByRole('button', { name: c.submitReviewButton, exact: true }).click()
  await expect(firstForm.getByRole('alert')).toContainText(c.reviewNotesRequired)
  await firstForm.locator('textarea').fill('Attach signed branch clinic sheet.')
  await firstForm.getByRole('button', { name: c.submitReviewButton, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(c.savedReview)
  await expect(page.getByText('Attach signed branch clinic sheet.')).toBeVisible()
})

test('live task workflow adapters send fetch requests without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const assignRecord = {
    id: 'live-ta-1',
    taskId: 'live-task-1',
    taskTitle: 'Live Task Workflow',
    projectId: 'live-proj-1',
    projectName: 'Live Project',
    departmentName: 'Health',
    volunteerAssignmentId: 'live-va-1',
    volunteerId: 'live-vol-1',
    volunteerName: 'Live Volunteer',
    branchName: 'Live Branch',
    areaName: 'Live Area',
    supervisorId: admin.id,
    supervisorName: admin.display_name,
    assignedByName: admin.display_name,
    status: 'IN_PROGRESS',
    latestProgressPercent: 40,
    submissionCount: 1,
    assignedAt: '2026-12-22T08:00:00Z',
    completedAt: null,
    canUpdateStatus: true,
    version: 1,
    updatedAt: '2026-12-22T08:00:00Z',
  }

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/api/v1/tasks/live-task-1/supervisor-assignments', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T08:00:00Z',
          taskId: 'live-task-1',
          taskTitle: 'Live Task Workflow',
          projectId: 'live-proj-1',
          projectName: 'Live Project',
          departmentName: 'Health',
          canAssign: true,
          supervisorOptions: [],
          assignments: [],
        },
      },
    })
  })
  await page.route('**/api/v1/task-assignments', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T08:00:00Z',
          canAssign: true,
          taskOptions: [],
          volunteerAssignmentOptions: [],
          records: [assignRecord],
        },
      },
    })
  })
  await page.route('**/api/v1/task-assignments/live-ta-1/progress', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T08:00:00Z',
          assignment: assignRecord,
          canSubmit: true,
          canReview: true,
          submissions: [],
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/tasks/live-task-1/supervisors')
  await expect(page.getByText('Live Task Workflow')).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/task-assignments')
  await expect(page.getByRole('link', { name: 'Live Task Workflow' })).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/task-assignments/live-ta-1/progress')
  await expect(page.getByText('Live Volunteer')).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
