import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { activityCopy } from '../src/features/activities/copy'
import { en } from '../src/i18n/locales/en/auth'
import { am } from '../src/i18n/locales/am/auth'

async function login(page: Page, email = 'super.admin@example.test', locale: 'en' | 'am' = 'en') {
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
  test(`activity directory, filters and creation workflows stay accessible (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = activityCopy[locale]
    const t = locale === 'en' ? en : am
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)
    await login(page, 'super.admin@example.test', locale)

    await page.goto('/activities')
    await expect(page.locator('.activity-list > li')).toHaveCount(5)
    await expect(page.locator(`a[href^="/activities/"]:not([href="/activities/new"])`)).toHaveCount(0)
    await responsive(page, `activities-${locale}`)

    await page.locator('#activity-search').fill('Missing-Activity-Term')
    await expect(page.getByText(c.empty, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: t.portClear, exact: true }).click()

    await page.locator('#activity-filters-toggle').click()
    await choose(page, 'activity-allocation', 'needs-branch')
    await expect(page.locator('.activity-list > li')).toHaveCount(1)
    await expect(page.locator('.facility-filter-chips')).toBeVisible()
    await page.getByRole('button', { name: `${c.removeFilter}: ${c.allocationFilter}`, exact: true }).click()
    await expect(page.locator('.activity-list > li')).toHaveCount(5)

    await page.locator('button[aria-controls="activity-detail-synthetic-work-incoming-panel"]').click()
    await expect(page.locator('#activity-detail-synthetic-work-incoming-panel')).toContainText(c.unassignedBranch)
    if (locale === 'en') {
      await page.setViewportSize({ width: 1440, height: 900 })
      expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
      await page.screenshot({ path: 'docs/screenshots/activities-expanded-en-1440.png', fullPage: true, animations: 'disabled' })
    }

    await page.locator('.directory-toolbar').getByRole('link', { name: c.create, exact: true }).click()
    await expect(page.locator('#activities-heading')).toHaveText(c.create)
    await responsive(page, `activity-create-${locale}`)

    await page.getByRole('button', { name: c.review, exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(c.invalid)

    await page.locator('#activity-title').fill(`Youth wellness clinic ${locale}`)
    await page.locator('#activity-code').fill(`YWC-${locale.toUpperCase()}`)
    await choose(page, 'activity-project', 'fictional-project-a')
    await choose(page, 'activity-state', 'OPEN')
    await page.locator('#activity-startDate').fill('2026-12-05')
    await page.locator('#activity-endDate').fill('2026-12-20')
    await page.locator('#activity-location').fill('Accessible community health hall')
    await page.locator('#activity-expected').fill('10')
    await page.locator('#activity-skills').fill('Youth peer facilitation')
    await page.locator('#activity-purpose').fill('Deliver preventive reproductive health information and referrals.')
    await choose(page, 'allocation-area-0', 'fictional-area-a')
    await page.locator('#allocation-target-0').fill('6')
    await page.locator('#allocation-due-0').fill('2026-12-18')
    await page.getByRole('button', { name: c.addAllocation, exact: true }).click()
    await choose(page, 'allocation-area-1', 'fictional-area-b')
    await page.locator('#allocation-target-1').fill('4')
    await page.locator('#allocation-due-1').fill('2026-12-20')
    await page.locator('#activity-reason').fill('Approved quarterly area allocation plan')

    await page.getByRole('button', { name: c.review, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.reviewTitle, exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: c.save, exact: true })).toBeDisabled()
    await page.locator('#activity-confirm').check()
    await page.getByRole('button', { name: c.save, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.saved, exact: true })).toBeVisible()

    await page.locator('.project-open').click()
    await expect(page.getByRole('heading', { name: `Youth wellness clinic ${locale}`, exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: `Youth wellness clinic ${locale}`, exact: true })).toBeVisible()

    if (locale === 'am') {
      expect(await page.locator('main').innerText()).not.toContain('።')
    }
  })
}

test('activities isolate area, project, volunteer and denied roles, propagate incoming work and keep returnTo', async ({ page }) => {
  test.setTimeout(150000)
  const c = activityCopy.en

  await login(page, 'super.admin@example.test')
  await page.goto('/activities/new')
  await page.locator('#activity-title').fill('Mobile youth outreach')
  await page.locator('#activity-code').fill('MYO-01')
  await choose(page, 'activity-project', 'fictional-project-a')
  await page.locator('#activity-startDate').fill('2026-12-06')
  await page.locator('#activity-endDate').fill('2026-12-19')
  await page.locator('#activity-location').fill('Local outreach tent')
  await page.locator('#activity-expected').fill('5')
  await page.locator('#activity-purpose').fill('Coordinate mobile youth outreach across Demo area A.')
  await page.locator('#allocation-target-0').fill('5')
  await page.locator('#allocation-due-0').fill('2026-12-19')
  await page.locator('#activity-reason').fill('Approved December expansion')
  await page.getByRole('button', { name: c.review, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: c.save, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.saved, exact: true })).toBeVisible()

  await login(page, 'area.manager@example.test')
  await page.goto('/activities')
  await expect(page.locator('.directory-toolbar a')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Mobile youth outreach', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Branch B outreach', exact: true })).toHaveCount(0)
  await page.goto('/activities/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await login(page, 'project.manager@example.test')
  await page.goto('/activities')
  await expect(page.locator('.activity-list > li')).toHaveCount(5)

  await login(page, 'volunteer@example.test')
  await page.goto('/activities')
  await expect(page.locator('.activity-list > li')).toHaveCount(2)
  await expect(page.locator('.directory-toolbar a')).toHaveCount(0)

  await login(page, 'hr@example.test')
  await page.goto('/activities')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await login(page, 'super.admin@example.test')
  await page.goto('/activities/new')
  await page.locator('#activity-title').fill('Unsaved draft guard')
  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.back, exact: true }).first().click()
  await expect(page.locator('#activity-title')).toHaveValue('Unsaved draft guard')

  await page.evaluate(() => { sessionStorage.clear(); window.dispatchEvent(new Event('focus')) })
  await expect(page.locator('#activity-title')).toHaveCount(0)
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/returnTo=%2Factivities%2Fnew/)
})

test('live activities retry POST with same idempotency key and reject invalid responses', async ({ page }) => {
  test.setTimeout(90000)
  const c = activityCopy.en
  const actor = {
    id: 'live-admin',
    display_name: 'Live administrator',
    email: 'admin@org.test',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const areas = [{ id: 'live-area-a', name: 'Live Area A', state: 'ACTIVE' }]
  const projects = [{ id: 'live-proj-a', code: 'LP-01', name: 'Live Project', startDate: '2026-12-01', endDate: '2026-12-31', state: 'ACTIVE' }]
  const records: Record<string, unknown>[] = []
  let complete = false
  let postAttempts = 0
  const keys: string[] = []
  const snapshot = () => ({
    ownerId: actor.id,
    complete,
    generatedAt: '2026-12-01T08:00:00Z',
    areas,
    projects,
    records,
  })

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'token' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/activities', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'GET') return r.fulfill({ json: { success: true, data: snapshot() } })
    const body = r.request().postDataJSON()
    keys.push(r.request().headers()['idempotency-key']!)
    postAttempts++
    if (postAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const created = {
      id: 'live-act-1',
      code: body.code,
      title: body.title,
      purpose: body.purpose,
      projectId: body.projectId,
      projectName: 'Live Project',
      startDate: body.startDate,
      endDate: body.endDate,
      locationRequirement: body.locationRequirement,
      skills: body.skills,
      expectedParticipants: body.expectedParticipants,
      state: body.state,
      version: 1,
      createdAt: '2026-12-01T09:00:00Z',
      allocations: body.allocations.map((a: { areaId: string; target: number; dueDate: string }, idx: number) => ({
        id: `live-alloc-${idx + 1}`,
        areaId: a.areaId,
        areaName: 'Live Area A',
        branchId: null,
        branchName: null,
        target: a.target,
        assigned: 0,
        dueDate: a.dueDate,
        state: 'ASSIGNED',
        needsBranchAllocation: true,
        volunteerIds: [],
        supervisorIds: [],
      })),
      history: [{ id: 'hist-1', actorId: actor.id, actor: actor.display_name, at: '2026-12-01T09:00:00Z', reason: body.reason, action: 'CREATE' }],
    }
    records.push(created)
    return r.fulfill({ json: { success: true, data: { id: created.id, snapshot: snapshot(), replayed: false } } })
  })

  await page.goto('http://127.0.0.1:5174/activities/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  complete = true
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()

  await page.locator('#activity-title').fill('Live Clinic Outreach')
  await page.locator('#activity-code').fill('LIVE-ACT-1')
  await choose(page, 'activity-project', 'live-proj-a')
  await page.locator('#activity-startDate').fill('2026-12-05')
  await page.locator('#activity-endDate').fill('2026-12-20')
  await page.locator('#activity-location').fill('Live community point')
  await page.locator('#activity-expected').fill('4')
  await page.locator('#activity-purpose').fill('Live activity creation end-to-end check.')
  await page.locator('#allocation-target-0').fill('4')
  await page.locator('#allocation-due-0').fill('2026-12-18')
  await page.locator('#activity-reason').fill('Approved live rollout')

  await page.getByRole('button', { name: c.review, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: c.save, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.save, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.saved, exact: true })).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
