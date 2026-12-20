import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { allowanceCopy } from '../src/features/finance/copy'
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
  test(`ALLOW-01..03 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = allowanceCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)
    await page.goto('/allowances')
    await expect(page.locator('#allowances-heading')).toHaveText(c.title)
    await expect(page.locator('.allowances-table tbody tr')).toHaveCount(8)
    const linkStyle = await page.locator('.allowances-table .activity-title-link').first().evaluate(el => {
      const s = getComputedStyle(el)
      return { color: s.color, decoration: s.textDecorationLine }
    })
    expect(linkStyle.color).not.toBe('rgb(0, 0, 238)')
    expect(linkStyle.decoration).toBe('none')
    await responsive(page, `allowances-${locale}`)

    await page.goto('/allowances/new')
    await expect(page.locator('#allowances-heading')).toHaveText(c.createTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `allowance-create-${locale}`)

    await page.goto('/allowances/synthetic-allowance-0')
    await expect(page.locator('#allowances-heading')).toHaveText(c.detailTitle)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectNoButtonOverlap(page, '.activity-detail-actions > a, .activity-detail-actions > button')
    await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
    await responsive(page, `allowance-detail-${locale}`)

    await page.goto('/allowances/synthetic-allowance-6/edit')
    await expect(page.locator('#allowances-heading')).toHaveText(c.editTitle)
    await responsive(page, `allowance-edit-${locale}`)
  })
}

test('J06 workflow runs create -> submit -> supervisor verify (redacted) -> P06 self-block -> finance approve updating budget', async ({ page }) => {
  test.setTimeout(240000)
  const c = allowanceCopy.en

  // HR denied
  await login(page, 'hr@example.test')
  await page.goto('/allowances')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Project Manager drafts and submits allowance
  await login(page, 'project.manager@example.test')
  await page.goto('/allowances/new')
  await page.getByRole('button', { name: c.submitCreateDraft, exact: true }).click()
  await expect(page.locator('#allowance-title')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#allowance-title')).toBeFocused()

  await page.locator('#allowance-title').fill('Peer outreach stipend')
  await page.locator('#allowance-amount').fill('500.00')
  await page.locator('#allowance-notes').fill('Stipend linked to verified orientation session.')

  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.cancelAction, exact: true }).click()
  await expect(page).toHaveURL(/\/allowances\/new$/)

  await page.getByRole('button', { name: c.submitCreateDraft, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedCreateHeading, exact: true })).toBeVisible()
  await page.getByRole('link', { name: c.viewDetailButton, exact: true }).click()
  const detailUrl = page.url()
  await expect(page.locator('#allowances-heading')).toHaveText(c.detailTitle)
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDecisionHeading, exact: true })).toBeVisible()

  // Field Supervisor verifies evidence with amounts hidden
  await login(page, 'field.supervisor@example.test')
  await page.goto(detailUrl)
  await expect(page.locator('.finance-metrics')).toContainText(c.amountHidden)
  await page.locator('#allowance-action-VERIFY_EVIDENCE').check()
  await page.locator('#allowance-reason').fill('Work confirmed against branch attendance log.')
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDecisionHeading, exact: true })).toBeVisible()

  // Finance Officer sees P06 self-approval restriction on synthetic-allowance-own-request
  await login(page, 'finance.officer@example.test')
  await page.goto('/allowances/synthetic-allowance-own-request')
  await expect(page.getByRole('heading', { name: c.selfApprovalTitle, exact: true })).toBeVisible()
  await expect(page.locator('#allowance-action-APPROVE')).toHaveCount(0)

  // Finance Officer approves the verified allowance -> reduces budget availability from 2,500.00 to 2,000.00
  await page.goto(detailUrl)
  await page.locator('#allowance-action-APPROVE').check()
  await page.locator('#allowance-reason').fill('Approved after evidence check.')
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDecisionHeading, exact: true })).toBeVisible()

  await page.goto('/budgets/synthetic-budget-a')
  await expect(page.locator('.finance-available')).toContainText('2,000.00')

  // Volunteer sees read-only own view
  await login(page, 'volunteer@example.test')
  await page.goto(detailUrl)
  await expect(page.locator('#allowance-decision-heading')).toHaveCount(0)
})

test('live allowances adapter retries GET, POST, and PATCH keeping idempotency key and handles 409 conflict without mock fallback', async ({ page }) => {
  const c = allowanceCopy.en
  const pm = {
    id: 'live-pm-1',
    display_name: 'Live PM',
    email: 'live.pm@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'PROJECT_MANAGER', scope: { kind: 'project', id: 'live-proj-a' } }],
  }
  const baseRow = {
    id: 'live-allow-1',
    title: 'Live stipend',
    projectId: 'live-proj-a',
    projectName: 'Live Project A',
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    budgetId: 'live-bud-1',
    budgetTitle: 'Live budget',
    budgetCode: 'BUD-1',
    budgetAvailableMinor: 250000,
    volunteerId: 'live-vol-1',
    volunteerName: 'Live Vol',
    supervisorId: 'live-sup-1',
    supervisorName: 'Live Sup',
    attendanceId: null,
    attendanceLabel: null,
    attendanceVerification: null,
    amountMinor: 50000,
    currency: 'ETB',
    state: 'DRAFT',
    createdBy: pm.id,
    createdByName: pm.display_name,
    verifiedBy: null,
    approvedBy: null,
    notes: '',
    version: 1,
    updatedAt: '2026-12-20T08:00:00Z',
    allowedActions: ['SUBMIT', 'CANCEL'],
    selfApprovalBlocked: false,
    selfDisburseBlocked: false,
  }
  const hist = [{ id: 'h-1', action: 'CREATE', actorId: pm.id, actorName: pm.display_name, at: '2026-12-20T08:00:00Z', state: 'DRAFT', reason: 'Drafted.', overrideByAdmin: false }]
  let getCalls = 0
  let postCalls = 0
  let decCalls = 0
  const postKeys: string[] = []
  const decKeys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: pm } }))
  await page.route('**/allowances/options', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: pm.id,
          generatedAt: '2026-12-20T09:00:00Z',
          projects: [{ id: 'live-proj-a', name: 'Live Project A', code: 'LIVE-A' }],
          budgets: [{ id: 'live-bud-1', code: 'BUD-1', title: 'Live budget', projectId: 'live-proj-a', branchId: 'live-branch-a', areaId: 'live-area-a', availableMinor: 250000, status: 'ACTIVE' }],
          volunteers: [{ id: 'live-vol-1', name: 'Live Vol' }],
          supervisors: [{ id: 'live-sup-1', name: 'Live Sup' }],
          attendances: [],
        },
      },
    })
  })
  await page.route('**/allowances', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'POST') {
      postCalls++
      postKeys.push(r.request().headers()['idempotency-key']!)
      if (postCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      return r.fulfill({ json: { success: true, data: { record: baseRow, history: hist, replayed: false } } })
    }
    getCalls++
    if (getCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: pm.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          variant: 'project',
          canCreate: true,
          amountsVisible: true,
          projects: [{ id: 'live-proj-a', name: 'Live Project A' }],
          branches: [{ id: 'live-branch-a', name: 'Live Branch A' }],
          records: [baseRow],
        },
      },
    })
  })
  await page.route('**/allowances/live-allow-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: { ownerId: pm.id, generatedAt: '2026-12-20T09:00:00Z', variant: 'project', amountsVisible: true, record: baseRow, history: hist },
      },
    })
  })
  await page.route('**/allowances/live-allow-1/decision', r => {
    decCalls++
    decKeys.push(r.request().headers()['idempotency-key']!)
    if (decCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    if (decCalls === 2) return r.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    return r.fulfill({
      json: {
        success: true,
        data: { record: { ...baseRow, state: 'SUBMITTED', version: 2, allowedActions: ['CANCEL'] }, history: hist, replayed: false },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/allowances')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('.allowances-table tbody tr')).toHaveCount(1)

  await page.goto('http://127.0.0.1:5174/allowances/new')
  await page.locator('#allowance-title').fill('Live stipend')
  await page.locator('#allowance-amount').fill('500.00')
  await page.getByRole('button', { name: c.submitCreateDraft, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitCreateDraft, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedCreateHeading, exact: true })).toBeVisible()
  expect(postKeys[0]).toBeTruthy()
  expect(postKeys[1]).toBe(postKeys[0])

  await page.goto('http://127.0.0.1:5174/allowances/live-allow-1')
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(c.staleConflictNote)
  await page.getByRole('button', { name: c.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedDecisionHeading, exact: true })).toBeVisible()
  expect(decKeys[0]).toBeTruthy()
  expect(decKeys[1]).toBe(decKeys[0])
  expect(decKeys[2]).toBe(decKeys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
