import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { personnelCopy } from '../src/features/personnel/copy'
import type { PersonnelRecord } from '../src/services/contracts/personnel'
import { en } from '../src/i18n/locales/en/auth'
import { am } from '../src/i18n/locales/am/auth'

async function login(page: Page, email = 'hr@example.test', locale: 'en' | 'am' = 'en') {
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

async function choose(page: Page, id: string, value: string) {
  await page.locator(`#${id}`).click()
  await page.locator(`#${id}-options [data-option-value="${value}"]`).click()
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
  test(`PERSON-01, PERSON-02 and PERSON-03 stay accessible and aligned (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = personnelCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)
    await login(page, 'super.admin@example.test', locale)

    await page.goto('/personnel')
    await expect(page.locator('#personnel-heading')).toHaveText(c.title)
    await expect(page.locator('.activity-list > li')).toHaveCount(5)
    await responsive(page, `personnel-${locale}`)

    // URL-persisted filters
    await page.locator('#personnel-filters-toggle').click()
    await choose(page, 'personnel-followup-filter', 'needs-job')
    await expect(page.locator('.activity-list > li')).toHaveCount(1)
    await expect(page).toHaveURL(/followup=needs-job/)

    await page.goto('/personnel/synthetic-staff-1')
    await expect(page.locator('#personnel-heading')).toHaveText(c.detailHeading)
    await responsive(page, `personnel-detail-${locale}`)

    await page.goto('/personnel/synthetic-staff-1/edit')
    await expect(page.locator('#personnel-heading')).toHaveText(c.editHeading)
    await expect(page.locator('#personnel-name')).toBeDisabled()
    await responsive(page, `personnel-edit-${locale}`)

    // Verify Cancel / Save changes buttons have clear spacing and never overlap at desktop & mobile
    await page.setViewportSize({ width: 1024, height: 900 })
    const cancelDesktop = await page.locator('.review-actions a.action-link').boundingBox()
    const saveDesktop = await page.locator('.review-actions button[type="submit"]').boundingBox()
    expect(saveDesktop!.x - (cancelDesktop!.x + cancelDesktop!.width)).toBeGreaterThanOrEqual(12)
    await page.setViewportSize({ width: 390, height: 900 })
    const cancelMobile = await page.locator('.review-actions a.action-link').boundingBox()
    const saveMobile = await page.locator('.review-actions button[type="submit"]').boundingBox()
    expect(saveMobile!.y - (cancelMobile!.y + cancelMobile!.height)).toBeGreaterThanOrEqual(12)

    // Verify missing personnel record shows neutral recordNotFound copy (not "This area") with Back link
    await page.goto('/personnel/missing-staff-id')
    await expect(page.getByRole('alert')).toContainText(locale === 'en' ? en.recordNotFound : am.recordNotFound)
    await expect(page.getByRole('alert').getByRole('link', { name: c.backPersonnel })).toBeVisible()
    await page.screenshot({ path: `docs/screenshots/personnel-not-found-${locale}-1024.png`, fullPage: true, animations: 'disabled' })
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/personnel/synthetic-staff-5/edit')
    await page.screenshot({ path: `docs/screenshots/personnel-staff5-edit-${locale}-1024.png`, fullPage: true, animations: 'disabled' })

    // PERSON-04 Organization placement overview
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/personnel/organization')
    await expect(page.locator('#personnel-heading')).toHaveText(c.orgTitle)
    await expect(page.locator('.personnel-org-table tbody tr')).toHaveCount(2)
    await expect(page.getByRole('navigation', { name: locale === 'en' ? en.navMain : am.navMain }).getByRole('link', { name: `${locale === 'en' ? en.navGoTo : am.navGoTo}: ${locale === 'en' ? en.personnelOrgNav : am.personnelOrgNav}` })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('navigation', { name: locale === 'en' ? en.navMain : am.navMain }).getByRole('link', { name: `${locale === 'en' ? en.navGoTo : am.navGoTo}: ${locale === 'en' ? en.personnelNav : am.personnelNav}`, exact: true })).not.toHaveAttribute('aria-current', 'page')
    await responsive(page, `personnel-org-${locale}`)

    await choose(page, 'personnel-org-area', 'fictional-area-a')
    await expect(page).toHaveURL(/area=fictional-area-a/)
    await expect(page.locator('.personnel-org-table tbody tr')).toHaveCount(1)
  })
}

test('HR scope isolation, 1-step edit syncing HrOverview, transfer confirm, dirty guard and returnTo recovery', async ({ page }) => {
  test.setTimeout(180000)
  const c = personnelCopy.en

  // Scoped HR sees only branch A (3 records), denied branch B detail
  await login(page, 'hr@example.test')
  await page.goto('/personnel')
  await expect(page.locator('.activity-list > li')).toHaveCount(3)
  await page.goto('/personnel/synthetic-staff-4')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Routine 1-step edit fills job title on synthetic-staff-3 and attaches PDF document
  await page.goto('/personnel/synthetic-staff-3/edit')
  await page.locator('#personnel-job').fill('Clinic assistant')
  await page.locator('#personnel-doc-file').setInputFiles({
    name: 'job-description.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%test\n'),
  })

  // Dirty guard check
  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.cancelAction, exact: true }).click()
  await expect(page).toHaveURL(/\/edit$/)

  await page.locator('#personnel-reason').fill('Assigned confirmed clinic assistant title.')
  await expect(page.locator('#personnel-edit-confirm')).toHaveCount(0)
  await page.getByRole('button', { name: c.saveButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()

  // Syncs live to HrOverview (/workspaces/hr) and links back cleanly
  await page.goto('/workspaces/hr')
  await expect(page.getByRole('navigation', { name: en.homeNav }).getByRole('link', { name: en.personnelNav })).toBeVisible()
  await expect(page.locator('.workspace-attention')).not.toContainText(en.hrJob)

  // returnTo recovery & unauthorized role denial
  await login(page, 'branch.manager@example.test')
  await page.goto('/personnel')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await page.goto('/sign-in')
  await page.getByRole('button', { name: en.signOut, exact: true }).click()
  await page.goto('/personnel/synthetic-staff-1')
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fpersonnel%2Fsynthetic-staff-1/)
  await page.locator('#email').fill('hr@example.test')
  await page.locator('#password').fill('Demo-only-2026!')
  await page.getByRole('button', { name: en.signIn, exact: true }).click()
  await expect(page).toHaveURL(/\/personnel\/synthetic-staff-1$/)
})

test('live personnel adapter retries PUT /personnel/{id} keeping idempotency key without mock fallback', async ({ page }) => {
  const c = personnelCopy.en
  const actor = {
    id: 'live-hr-1',
    display_name: 'Live HR',
    email: 'live.hr@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'HR', scope: { kind: 'branch', id: 'live-branch-a' } }],
  }
  const branches = [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', areaName: 'Live Area A', state: 'ACTIVE' as const }]
  let record: PersonnelRecord = {
    id: 'live-staff-1',
    name: 'Live Staff Member',
    jobTitle: 'Coordinator',
    department: 'Programs',
    contactPhone: '',
    emergencyContact: '',
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    employment: 'ACTIVE',
    account: 'NONE',
    linkedAccount: false,
    linkedUserId: null,
    loginEmail: null,
    notes: '',
    documents: [],
    needsContact: true,
    needsJob: false,
    canEdit: true,
    version: 1,
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-01T08:00:00Z',
    history: [],
  }

  let failLoad = true
  let putAttempts = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/personnel', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (failLoad) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({ json: { success: true, data: { ownerId: actor.id, complete: true, generatedAt: '2026-12-02T09:00:00Z', branches, records: [record] } } })
  })
  await page.route('**/personnel/live-staff-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'PUT') {
      const body = r.request().postDataJSON()
      keys.push(r.request().headers()['idempotency-key']!)
      putAttempts++
      if (putAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      const at = '2026-12-02T10:00:00Z'
      const snapVals = { name: record.name, jobTitle: record.jobTitle, department: record.department, contactPhone: record.contactPhone, emergencyContact: record.emergencyContact, branchId: record.branchId, employment: record.employment, notes: record.notes, documentCount: record.documents.length }
      const nextVals = { name: body.name, jobTitle: body.jobTitle, department: body.department, contactPhone: body.contactPhone, emergencyContact: body.emergencyContact, branchId: body.branchId, employment: body.employment, notes: body.notes, documentCount: body.documents.length }
      record = {
        ...record,
        contactPhone: body.contactPhone,
        needsContact: !body.contactPhone,
        version: record.version + 1,
        updatedAt: at,
        history: [...record.history, { id: 'h-1', actorId: actor.id, actor: actor.display_name, at, action: 'UPDATE', reason: body.reason, before: snapVals, after: nextVals }],
      }
      return r.fulfill({ json: { success: true, data: { record, snapshot: { ownerId: actor.id, complete: true, generatedAt: at, branches, records: [record] }, replayed: false } } })
    }
    return r.fulfill({ json: { success: true, data: { ownerId: actor.id, generatedAt: '2026-12-02T09:10:00Z', branches, record } } })
  })

  await page.goto('http://127.0.0.1:5174/personnel')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  failLoad = false
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('.activity-list > li')).toHaveCount(1)

  await page.getByRole('link', { name: `${c.editAction}: Live Staff Member`, exact: true }).click()
  await page.locator('#personnel-phone').fill('+251911555666')
  await page.locator('#personnel-reason').fill('Updated live contact phone.')
  await page.getByRole('button', { name: c.saveButton, exact: true }).click()
  await expect(page.locator('#personnel-edit-error')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.saveButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
