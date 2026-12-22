import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { organizationsCopy } from '../src/features/organization/orgCopy'
import { tasksCopy } from '../src/features/tasks/copy'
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
  test(`ORG-01, TASK-01, and TASK-02 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const oc = organizationsCopy[locale]
    const tc = tasksCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)

    await page.goto('/organizations')
    await expect(page.locator('#organizations-heading')).toHaveText(oc.title)
    await responsive(page, `organizations-${locale}`)

    await page.goto('/projects/fictional-project-a/tasks')
    await expect(page.locator('#project-tasks-heading')).toContainText(tc.title)
    await responsive(page, `project-tasks-${locale}`)

    await login(page, 'field.supervisor@example.test', locale)
    await page.goto('/tasks/supervised')
    await expect(page.locator('#supervised-tasks-heading')).toHaveText(tc.supervisedTitle)
    await responsive(page, `supervised-tasks-${locale}`)

    if (locale === 'en') {
      const expandBtn = page.locator('.supervised-task-card .supervised-toggle-btn').first()
      await expandBtn.click()
      await expect(page.locator('.supervised-eligible-list dt').first()).toBeVisible()
      await page.setViewportSize({ width: 1440, height: 900 })
      expect(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations,
      ).toEqual([])
      await page.screenshot({ path: 'docs/screenshots/supervised-tasks-expanded-en-1440.png', fullPage: true, animations: 'disabled' })
    }
  })
}

test('ORG-01, TASK-01, and TASK-02 enforce role access and support create, edit, and eligible volunteer inspection', async ({ page }) => {
  test.setTimeout(180000)
  const oc = organizationsCopy.en
  const tc = tasksCopy.en

  // Denied checks
  await login(page, 'project.manager@example.test')
  await page.goto('/organizations')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/tasks/supervised')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // PM creates and edits a project task
  await page.goto('/projects/fictional-project-a/tasks')
  await page.getByRole('button', { name: tc.createButton, exact: true }).click()
  await page.locator('#task-title').fill('Clinic supplies inventory')
  await page.locator('#task-start').fill('2026-12-22')
  await page.locator('#task-due').fill('2026-12-28')
  await page.locator('#task-deliverables').fill('Inventory checklist submitted')
  await page.getByRole('button', { name: tc.saveCreate, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(tc.savedCreate)
  await expect(page.getByText('Clinic supplies inventory')).toBeVisible()

  await page.getByRole('button', { name: `${tc.editButton}: Clinic supplies inventory` }).click()
  await page.locator('#task-title').fill('Clinic supplies inventory updated')
  await page.getByRole('button', { name: tc.saveEdit, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(tc.savedEdit)
  await expect(page.getByText('Clinic supplies inventory updated')).toBeVisible()

  // Super Admin creates and edits an organization
  await login(page, 'super.admin@example.test')
  await page.goto('/organizations')
  await page.getByRole('button', { name: oc.createButton, exact: true }).click()
  await page.locator('#org-code').fill('partner-one')
  await page.locator('#org-name').fill('Partner One Ethiopia')
  await page.locator('#org-email').fill('hello@partner.example.test')
  await page.getByRole('button', { name: oc.saveCreate, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(oc.savedCreate)
  await expect(page.getByText('Partner One Ethiopia')).toBeVisible()

  await page.getByRole('button', { name: `${oc.editButton}: Partner One Ethiopia` }).click()
  await page.locator('#org-status-INACTIVE').check()
  await page.getByRole('button', { name: oc.saveEdit, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(oc.savedEdit)

  // Field Supervisor expands eligible volunteers on a delegated task
  await login(page, 'field.supervisor@example.test')
  await page.goto('/tasks/supervised')
  const firstBtn = page.locator('.supervised-task-card .supervised-toggle-btn').first()
  await firstBtn.click()
  await expect(page.locator('.supervised-eligible-list dt').first()).toBeVisible()
})

test('live org and task adapters send fetch requests without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const org = {
    id: 'live-org-1',
    code: 'FGAE',
    name: 'Live Organization',
    description: null,
    email: 'info@example.org',
    phone: null,
    website: 'https://example.org',
    address: 'Addis Ababa',
    status: 'ACTIVE',
    version: 1,
    updatedAt: '2026-12-22T08:00:00Z',
  }
  const task = {
    id: 'live-task-1',
    projectId: 'live-proj-1',
    projectName: 'Live Project',
    departmentId: 'dept-health',
    departmentName: 'Health',
    title: 'Live Outreach Task',
    description: null,
    priority: 'HIGH',
    startDate: '2026-12-22',
    dueDate: '2026-12-29',
    expectedDeliverables: 'Report uploaded',
    supervisorId: admin.id,
    supervisorName: admin.display_name,
    version: 1,
    updatedAt: '2026-12-22T08:00:00Z',
  }

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/organizations', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: { success: true, data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T08:00:00Z', records: [org] } },
    })
  })
  await page.route('**/api/v1/projects/live-proj-1/tasks', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T08:00:00Z',
          projectId: 'live-proj-1',
          projectName: 'Live Project',
          areaId: 'live-area-1',
          areaName: 'Live Area',
          canWrite: true,
          departments: [{ id: 'dept-health', code: 'HEALTH', name: 'Health' }],
          tasks: [task],
        },
      },
    })
  })
  await page.route('**/api/v1/tasks/supervised', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T08:00:00Z',
          tasks: [{ ...task, eligibleCount: 1, assignedAt: '2026-12-22T08:00:00Z', notes: 'Live note' }],
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/organizations')
  await expect(page.getByText('Live Organization')).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/projects/live-proj-1/tasks')
  await expect(page.getByText('Live Outreach Task')).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/tasks/supervised')
  await expect(page.getByText('Live Outreach Task')).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
