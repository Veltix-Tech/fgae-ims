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
  test(`BUDGET-01..04 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = budgetCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)
    await page.goto('/budgets')
    await expect(page.locator('#budgets-heading')).toHaveText(c.title)
    await expect(page.locator('.budgets-table tbody tr')).toHaveCount(2)
    await expect(page.getByRole('link', { name: c.createButton, exact: true })).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.finance-row-actions > a')
    await responsive(page, `budgets-${locale}`)

    await page.goto('/budgets/new')
    await expect(page.locator('#budgets-heading')).toHaveText(c.createTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `budget-create-${locale}`)

    await page.goto('/budgets/synthetic-budget-a')
    await expect(page.locator('#budgets-heading')).toHaveText(c.detailTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.activity-detail-actions > a, .activity-detail-actions > button')
    await responsive(page, `budget-detail-${locale}`)

    await page.goto('/budgets/synthetic-budget-a/edit')
    await expect(page.locator('#budgets-heading')).toHaveText(c.editTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `budget-edit-${locale}`)
  })
}

test('BUDGET workflow enforces scope/write denial, creates, views detail, edits with confirmation and syncs portfolio', async ({ page }) => {
  test.setTimeout(180000)
  const c = budgetCopy.en

  // Project Manager read-only scope isolation & write routes denied
  await login(page, 'project.manager@example.test')
  await page.goto('/budgets')
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.budgets-table tbody')).toContainText('BUD-DEMO-A')
  await expect(page.locator('.budgets-table tbody')).not.toContainText('BUD-DEMO-B')
  await expect(page.getByRole('link', { name: c.createButton, exact: true })).toHaveCount(0)
  await expect(page.getByText(c.readOnlyNote).first()).toBeVisible()
  await page.goto('/budgets/synthetic-budget-a')
  await expect(page.getByRole('link', { name: c.editButton, exact: true })).toHaveCount(0)
  await page.goto('/budgets/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/budgets/synthetic-budget-a/edit')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Super Admin creates new budget -> validates after submit -> dirty guard -> persists
  await login(page, 'super.admin@example.test')
  await page.goto('/budgets/new')
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.locator('#budget-code')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#budget-code')).toBeFocused()

  await page.locator('#budget-code').fill('BUD-2026-EXT')
  await page.locator('#budget-title').fill('Outreach logistics reserve')
  await page.locator('#budget-amount').fill('1500.50')
  await page.locator('#budget-reason').fill('Approved supplemental reserve.')

  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.cancelAction, exact: true }).click()
  await expect(page).toHaveURL(/\/budgets\/new$/)

  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedCreateHeading, exact: true })).toBeVisible()
  await expect(page.locator('.membership-saved')).toContainText('1,500.50')

  await page.getByRole('link', { name: c.viewDetailButton, exact: true }).click()
  await expect(page).toHaveURL(/\/budgets\/budget-/)
  await expect(page.locator('#budgets-heading')).toHaveText(c.detailTitle)

  // Edit seeded budget: reduce/freeze requires confirm checkbox & reason
  await page.goto('/budgets/synthetic-budget-a/edit')
  await page.locator('#budget-amount').fill('3800.00')
  await page.locator('#budget-status-FROZEN').check()
  await page.locator('#budget-reason').fill('Quarterly reserve pause and reallocation.')
  await page.getByRole('button', { name: c.submitEdit, exact: true }).click()
  await expect(page.locator('#budget-edit-confirm')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#budget-edit-confirm')).toBeFocused()

  await page.locator('#budget-edit-confirm').check()
  await page.getByRole('button', { name: c.submitEdit, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedEditHeading, exact: true })).toBeVisible()
  await expect(page.locator('.membership-saved')).toContainText('2,300.00')

  await page.getByRole('link', { name: c.viewDetailButton, exact: true }).click()
  await expect(page.locator('.project-history-list li')).toHaveCount(2)
  await expect(page.locator('.finance-diff-grid').first()).toContainText('4,000.00')
  await expect(page.locator('.finance-diff-grid').first()).toContainText('3,800.00')

  // HR role denied
  await login(page, 'hr@example.test')
  await page.goto('/budgets')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
})

test('live budgets adapter retries GET, POST, and PUT keeping idempotency key and handles 409 conflict without mock fallback', async ({ page }) => {
  const c = budgetCopy.en
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const projects = [{ id: 'live-proj-a', name: 'Live Project A', code: 'LIVE-A' }]
  const branches = [{ id: 'live-branch-a', name: 'Live Branch A', areaId: 'live-area-a', areaName: 'Live Area A' }]
  const record = {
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
  }
  let getCalls = 0
  let postCalls = 0
  let putCalls = 0
  const postKeys: string[] = []
  const putKeys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/budgets/options', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: { ownerId: admin.id, generatedAt: '2026-12-20T09:00:00Z', projects, branches },
      },
    })
  })
  await page.route('**/budgets', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'POST') {
      postCalls++
      postKeys.push(r.request().headers()['idempotency-key']!)
      if (postCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      const body = r.request().postDataJSON()
      return r.fulfill({
        json: {
          success: true,
          data: {
            record: { ...record, id: 'live-bud-2', code: body.code, title: body.title, committedMinor: 0, availableMinor: body.allocatedMinor, version: 1 },
            history: [{ id: 'h-2', action: 'CREATE', actorId: admin.id, actorName: admin.display_name, at: '2026-12-20T09:30:00Z', reason: body.reason || 'Created.' }],
            replayed: false,
          },
        },
      })
    }
    getCalls++
    if (getCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          canWrite: true,
          totals: { count: 1, allocatedMinor: 500000, committedMinor: 100000, availableMinor: 99900 },
          projects: [{ id: 'live-proj-a', name: 'Live Project A' }],
          branches: [{ id: 'live-branch-a', name: 'Live Branch A' }],
          records: [record],
        },
      },
    })
  })
  await page.route('**/budgets/live-bud-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'GET') {
      return r.fulfill({
        json: {
          success: true,
          data: {
            ownerId: admin.id,
            generatedAt: '2026-12-20T09:00:00Z',
            canWrite: true,
            record,
            history: [{ id: 'h-1', action: 'CREATE', actorId: admin.id, actorName: admin.display_name, at: '2026-12-20T08:00:00Z', reason: 'Initial.' }],
            options: { projects, branches },
          },
        },
      })
    }
    putCalls++
    putKeys.push(r.request().headers()['idempotency-key']!)
    if (putCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    if (putCalls === 2) return r.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          record: { ...record, title: 'Outreach reserve updated', version: 2, availableMinor: 123400 },
          history: [{ id: 'h-1', action: 'CREATE', actorId: admin.id, actorName: admin.display_name, at: '2026-12-20T08:00:00Z', reason: 'Initial.' }],
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/budgets')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('.budgets-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.finance-available')).toContainText('999.00')

  await page.goto('http://127.0.0.1:5174/budgets/new')
  await page.locator('#budget-code').fill('BUD-LIVE-NEW')
  await page.locator('#budget-title').fill('Live created reserve')
  await page.locator('#budget-amount').fill('2500.00')
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitCreate, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedCreateHeading, exact: true })).toBeVisible()
  expect(postKeys[0]).toBeTruthy()
  expect(postKeys[1]).toBe(postKeys[0])

  await page.goto('http://127.0.0.1:5174/budgets/live-bud-1/edit')
  await page.locator('#budget-title').fill('Outreach reserve updated')
  await page.locator('#budget-reason').fill('Updated title via live backend test.')
  await page.getByRole('button', { name: c.submitEdit, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitEdit, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(c.staleConflictNote)
  await page.getByRole('button', { name: c.submitEdit, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedEditHeading, exact: true })).toBeVisible()
  await expect(page.locator('.membership-saved')).toContainText('1,234.00')
  expect(putKeys[0]).toBeTruthy()
  expect(putKeys[1]).toBe(putKeys[0])
  expect(putKeys[2]).toBe(putKeys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
