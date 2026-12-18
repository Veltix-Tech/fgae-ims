import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { activityCopy } from '../src/features/activities/copy'
import { assignmentCopy } from '../src/features/assignments/copy'
import type { AssignmentRecord } from '../src/services/contracts/assignments'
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
  test(`ALLOC-02 branch progress and ASSIGN-01/02 workflows stay accessible (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const ac = activityCopy[locale]
    const c = assignmentCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)
    await login(page, 'super.admin@example.test', locale)

    // ALLOC-02 /branch-progress
    await page.goto('/branch-progress')
    await expect(page.locator('#branch-progress-heading')).toHaveText(ac.progressTitle)
    await expect(page.locator('.activity-list > li')).toHaveCount(5)
    for (const checkWidth of [1024, 1440]) {
      await page.setViewportSize({ width: checkWidth, height: 900 })
      const pillBox = (await page.locator('.activity-followup-pill').first().boundingBox())!
      const headerLeft = await page.locator('.activity-columns > span').nth(3).evaluate(el => el.getBoundingClientRect().left)
      const badgesLeft = await page.locator('.activity-badges').first().evaluate(el => el.getBoundingClientRect().left)
      expect(pillBox.height).toBeLessThan(32)
      expect(Math.abs(badgesLeft - headerLeft)).toBeLessThan(3)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await responsive(page, `branch-progress-${locale}`)

    // Filter by unplaced gap, expand ACT-INFO-03 drawer, and verify Allocate link
    await expect(page.locator('#branch-progress-filters-toggle')).toBeVisible()
    await page.locator('#branch-progress-filters-toggle').click()
    await choose(page, 'branch-progress-gap', 'unplaced')
    await expect(page.locator('.activity-list > li')).toHaveCount(1)
    await expect(page.locator('.activity-list > li').first()).toContainText('ACT-INFO-03')
    await page.locator('.activity-detail-toggle').first().click()
    await expect(page.getByRole('link', { name: ac.progressOpenAllocate, exact: true })).toBeVisible()

    // ASSIGN-01 /assignments
    await page.goto('/assignments')
    await expect(page.locator('#assignments-heading')).toHaveText(c.title)
    await expect(page.locator('.activity-list > li')).toHaveCount(2)
    await responsive(page, `assignments-${locale}`)

    // Expand drawer & verify accessibility + URL-persisted Needs supervisor filter
    await page.locator('.activity-detail-toggle').first().click()
    await page.evaluate(async () => {
      await Promise.all(
        document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})),
      )
    })
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
    await page.locator('#assignment-filters-toggle').click()
    await choose(page, 'assignment-supervision', 'needs-supervisor')
    await expect(page.locator('.activity-list > li')).toHaveCount(1)
    await expect(page).toHaveURL(/supervision=needs-supervisor/)

    // ASSIGN-02 /assignments/new opens cleanly blank before the user makes selections
    await page.goto('/assignments/new')
    await expect(page.locator('#assignments-heading')).toHaveText(c.createHeading)
    await expect(page.locator('#assignment-work')).toHaveAttribute('data-value', '')
    await expect(page.locator('#assignment-volunteer')).toBeDisabled()
    await expect(page.locator('#assignment-start')).toHaveValue('')
    await expect(page.locator('#assignment-end')).toHaveValue('')
    await expect(page.locator('.activity-cancel-warning')).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, 0))
    await responsive(page, `assignment-create-${locale}`)

    // Selecting ACT-EDU-02 + Demo 8 + overlapping dates triggers conflict panel
    await choose(page, 'assignment-work', 'synthetic-work-education')
    await choose(page, 'assignment-volunteer', 'fictional-person-7')
    await page.locator('#assignment-start').fill('2026-11-10')
    await page.locator('#assignment-end').fill('2026-11-28')
    await expect(page.locator('.activity-cancel-warning')).toBeVisible()

    // Shift to non-overlapping dates inside ACT-EDU-02 bounds (2026-11-26..2026-11-28)
    await page.locator('#assignment-start').fill('2026-11-26')
    await page.locator('#assignment-end').fill('2026-11-28')
    await expect(page.locator('.activity-cancel-warning')).toHaveCount(0)
    await choose(page, 'assignment-supervisor', 'fictional-person-5')
    await page.locator('#assignment-reason').fill('Scheduled youth facilitation assignment')
    await page.getByRole('button', { name: c.reviewButton, exact: true }).click()
    await page.locator('#assignment-confirm').check()
    await page.getByRole('button', { name: c.scheduleButton, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()

    // ASSIGN-03 /assignments/:id & ASSIGN-04 /assignments/:id/edit
    await page.getByRole('link', { name: c.openAssignment, exact: true }).click()
    await expect(page).toHaveURL(/\/assignments\/synthetic-assignment-/)
    await expect(page.locator('#assignments-heading')).toHaveText(c.detailHeading)
    await responsive(page, `assignment-detail-${locale}`)

    await page.getByRole('link', { name: c.editAction, exact: true }).click()
    await expect(page).toHaveURL(/\/assignments\/synthetic-assignment-[^/]+\/edit$/)
    await expect(page.locator('#assignments-heading')).toHaveText(c.editHeading)
    await responsive(page, `assignment-edit-${locale}`)

    await choose(page, 'assignment-edit-facility', 'synthetic-facility-a2')
    await expect(page.locator('#assignment-edit-confirm')).toHaveCount(0)
    await page.locator('#assignment-edit-reason').fill('Switch clinic location cleanly in one step')
    await page.getByRole('button', { name: c.saveEditButton, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.editedHeading, exact: true })).toBeVisible()
    await page.getByRole('link', { name: c.openAssignment, exact: true }).click()
    await page.getByRole('button', { name: c.historyHeading, exact: true }).click()
    await expect(page.locator('.review-history > li')).toHaveCount(2)

    // Reload /assignments -> persisted new assignment appears cleanly
    await page.goto('/assignments')
    await expect(page.locator('.activity-list > li')).toHaveCount(3)
  })
}

test('J04 role isolation, overlap policy acknowledgment, dirty guard and returnTo recovery', async ({ page }) => {
  test.setTimeout(180000)
  const ac = activityCopy.en
  const c = assignmentCopy.en

  // Super Admin creates J04 open activity across Area A and Area B
  await login(page, 'super.admin@example.test')
  await page.goto('/activities/new')
  await page.locator('#activity-title').fill('J04 Coordination Drive')
  await page.locator('#activity-code').fill('J04-DRV-1')
  await choose(page, 'activity-project', 'fictional-project-a')
  await page.locator('#activity-startDate').fill('2026-11-18')
  await page.locator('#activity-endDate').fill('2026-12-05')
  await page.locator('#activity-location').fill('Main outreach site')
  await page.locator('#activity-expected').fill('6')
  await page.locator('#activity-purpose').fill('Deliver coordinated community drive.')
  await choose(page, 'allocation-area-0', 'fictional-area-a')
  await page.locator('#allocation-target-0').fill('4')
  await page.locator('#allocation-due-0').fill('2026-12-01')
  await page.getByRole('button', { name: ac.addAllocation, exact: true }).click()
  await choose(page, 'allocation-area-1', 'fictional-area-b')
  await page.locator('#allocation-target-1').fill('2')
  await page.locator('#allocation-due-1').fill('2026-12-04')
  await page.locator('#activity-reason').fill('Authorized J04 drive')
  await page.getByRole('button', { name: ac.review, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: ac.save, exact: true }).click()
  await expect(page.getByRole('heading', { name: ac.saved, exact: true })).toBeVisible()

  // Area Manager A uses ALLOC-02 /branch-progress (scoped strictly to Area A), navigates to allocate 2 -> Demo branch A
  await login(page, 'area.manager@example.test')
  await page.goto('/branch-progress')
  await expect(page.locator('#branch-progress-search')).toBeVisible()
  await page.locator('#branch-progress-search').fill('J04-DRV-1')
  await expect(page.locator('.activity-list > li')).toHaveCount(1)
  await expect(page.locator('.activity-list > li')).not.toContainText('Demo area B')
  await page.locator('.activity-detail-toggle').first().click()
  await page.getByRole('link', { name: ac.progressOpenAllocate, exact: true }).click()
  await expect(page).toHaveURL(/\/activities\/.*\/allocate$/)
  await page.locator('#branch-alloc-target-0').fill('2')
  await page.locator('#branch-alloc-due-0').fill('2026-11-30')
  await page.locator('#allocate-reason').fill('Initial branch placement for J04')
  await page.getByRole('button', { name: ac.reviewAllocation, exact: true }).click()
  await page.locator('#allocate-confirm').check()
  await page.getByRole('button', { name: ac.saveAllocation, exact: true }).click()
  await expect(page.getByRole('heading', { name: ac.allocatedSaved, exact: true })).toBeVisible()

  // Branch Manager A sees updated /branch-progress blocked, opens /assignments & /assignments/new
  await login(page, 'branch.manager@example.test')
  await page.goto('/branch-progress')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await page.goto('/assignments/new')
  const j04OptionValue = await page.locator('#assignment-work-options button').filter({ hasText: 'J04-DRV-1' }).first().getAttribute('data-option-value')
  await choose(page, 'assignment-work', j04OptionValue!)
  await choose(page, 'assignment-volunteer', 'fictional-person-7')
  await page.locator('#assignment-start').fill('2026-11-19')
  await page.locator('#assignment-end').fill('2026-11-24')
  // Overlaps assignment-1 (2026-11-17..2026-11-25) -> explicit acknowledgment required
  await expect(page.locator('#assignment-conflict-ack')).toBeVisible()
  await page.locator('#assignment-reason').fill('Overlapping assignment decision')
  await page.getByRole('button', { name: c.reviewButton, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(c.conflictAckRequired)

  // Dirty guard prompt when navigating away with unsaved assignment entries
  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.back, exact: true }).click()
  await expect(page).toHaveURL(/\/assignments\/new$/)

  await page.locator('#assignment-conflict-ack').check()
  await choose(page, 'assignment-supervisor', 'fictional-person-5')
  await page.getByRole('button', { name: c.reviewButton, exact: true }).click()
  await page.locator('#assignment-confirm').check()
  await page.getByRole('button', { name: c.scheduleButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()

  // returnTo recovery after sign out -> /assignments/new
  await page.goto('/sign-in')
  await page.getByRole('button', { name: en.signOut, exact: true }).click()
  await page.goto('/assignments/new')
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fassignments%2Fnew/)
  await page.locator('#email').fill('branch.manager@example.test')
  await page.locator('#password').fill('Demo-only-2026!')
  await page.getByRole('button', { name: en.signIn, exact: true }).click()
  await expect(page).toHaveURL(/\/assignments\/new$/)

  // Field Supervisor sees newly assigned J04-DRV-1 + historical assignment-2, not assignment-1
  await login(page, 'field.supervisor@example.test')
  await page.goto('/assignments')
  await expect(page.locator('.activity-list > li')).toHaveCount(2)
  await expect(page.locator('.activity-list')).toContainText('J04-DRV-1')
  await page.goto('/assignments/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Volunteer Manager read-only without Schedule CTA
  await login(page, 'volunteer.manager@example.test')
  await page.goto('/assignments')
  await expect(page.locator('#assignments-heading')).toHaveText(c.title)
  await expect(page.getByRole('link', { name: c.create, exact: true })).toHaveCount(0)

  // HR denied
  await login(page, 'hr@example.test')
  await page.goto('/assignments')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
})

test('live branch-progress and assignments endpoints retry with same idempotency key and avoid mock fallback', async ({ page }) => {
  test.setTimeout(120000)
  const ac = activityCopy.en
  const c = assignmentCopy.en
  const actor = {
    id: 'live-bm-1',
    display_name: 'Live Branch Manager',
    email: 'bm@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [
      { role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } },
    ],
  }
  const branchProgressPayload = {
    ownerId: actor.id,
    complete: true,
    generatedAt: '2026-12-01T09:00:00Z',
    areas: [{ id: 'live-area-a', name: 'Live Area A', state: 'ACTIVE' }],
    branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', state: 'ACTIVE' }],
    records: [
      {
        areaAllocationId: 'live-alloc-1',
        activityId: 'live-act-1',
        activityCode: 'LIVE-ACT-1',
        activityTitle: 'Live Clinic Outreach',
        activityState: 'OPEN',
        projectId: null,
        projectName: null,
        startDate: '2026-12-05',
        endDate: '2026-12-20',
        areaId: 'live-area-a',
        areaName: 'Live Area A',
        areaTarget: 4,
        placedTarget: 2,
        unplacedTarget: 2,
        assignedTotal: 0,
        submittedAttendance: 0,
        verifiedAttendance: 0,
        pendingAttendance: 0,
        dueDate: '2026-12-18',
        state: 'ASSIGNED',
        needsBranchAllocation: false,
        canAllocate: true,
        branches: [
          {
            allocationId: 'live-br-alloc-1',
            activityId: 'live-act-1',
            activityCode: 'LIVE-ACT-1',
            activityTitle: 'Live Clinic Outreach',
            activityState: 'OPEN',
            areaId: 'live-area-a',
            areaName: 'Live Area A',
            branchId: 'live-branch-a',
            branchName: 'Live Branch A',
            branchState: 'ACTIVE',
            target: 2,
            assigned: 0,
            submittedAttendance: 0,
            verifiedAttendance: 0,
            pendingAttendance: 0,
            dueDate: '2026-12-16',
            state: 'ASSIGNED',
            missingSupervisorCount: 0,
          },
        ],
      },
    ],
  }

  let storedAssignments: AssignmentRecord[] = []
  const workOptions = [
    {
      allocationId: 'live-br-alloc-1',
      areaAllocationId: 'live-alloc-1',
      activityId: 'live-act-1',
      activityCode: 'LIVE-ACT-1',
      activityTitle: 'Live Clinic Outreach',
      projectId: null,
      projectName: null,
      areaId: 'live-area-a',
      areaName: 'Live Area A',
      branchId: 'live-branch-a',
      branchName: 'Live Branch A',
      target: 2,
      assigned: 0,
      remaining: 2,
      activityStartDate: '2026-12-05',
      dueDate: '2026-12-16',
      activityState: 'OPEN',
      state: 'ASSIGNED',
    },
  ]
  const snapshotData = () => ({
    ownerId: actor.id,
    complete: true,
    generatedAt: '2026-12-01T09:10:00Z',
    variant: 'global',
    conflictPolicy: 'WARN_ALLOW',
    branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', state: 'ACTIVE' }],
    workOptions,
    volunteers: [{ id: 'live-vol-1', name: 'Live Volunteer', branchId: 'live-branch-a', state: 'ACTIVE', activeAssignments: [] }],
    supervisors: [{ id: 'live-sup-1', name: 'Live Supervisor', branchIds: ['live-branch-a'] }],
    facilities: [{ id: 'live-fac-1', branchId: 'live-branch-a', name: 'Live Clinic Room', state: 'ACTIVE' }],
    records: storedAssignments,
  })

  let bpFail = true
  let postAttempts = 0
  const postKeys: string[] = []

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'token' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/branch-progress', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (bpFail) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({ json: { success: true, data: branchProgressPayload } })
  })
  await page.route('**/assignments', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'GET') return r.fulfill({ json: { success: true, data: snapshotData() } })
    const body = r.request().postDataJSON()
    postKeys.push(r.request().headers()['idempotency-key']!)
    postAttempts++
    if (postAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const record: AssignmentRecord = {
      id: 'live-assign-1',
      activityId: 'live-act-1',
      activityCode: 'LIVE-ACT-1',
      activityTitle: 'Live Clinic Outreach',
      projectId: null,
      projectName: null,
      areaAllocationId: 'live-alloc-1',
      areaId: 'live-area-a',
      areaName: 'Live Area A',
      branchAllocationId: body.allocationId,
      branchId: 'live-branch-a',
      branchName: 'Live Branch A',
      facilityId: body.facilityId,
      facilityName: body.facilityId ? 'Live Clinic Room' : null,
      volunteerId: body.volunteerId,
      volunteerName: 'Live Volunteer',
      supervisorId: body.supervisorId,
      supervisorName: body.supervisorId ? 'Live Supervisor' : null,
      historicalSupervisorIds: [],
      startDate: body.startDate,
      endDate: body.endDate,
      state: 'ACTIVE',
      conflictAcknowledged: body.conflictAcknowledged,
      submittedAttendance: 0,
      pendingAttendance: 0,
      verifiedAttendance: 0,
      rejectedAttendance: 0,
      needsSupervisor: false,
      version: 1,
      createdAt: '2026-12-01T09:15:00Z',
      updatedAt: '2026-12-01T09:15:00Z',
      history: [{ id: 'h-1', actorId: actor.id, actor: actor.display_name, at: '2026-12-01T09:15:00Z', action: 'CREATE', reason: body.reason }],
    }
    storedAssignments = [record]
    return r.fulfill({ json: { success: true, data: { record, snapshot: snapshotData(), replayed: false } } })
  })

  await page.goto('http://127.0.0.1:5174/branch-progress')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  bpFail = false
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('#branch-progress-heading')).toHaveText(ac.progressTitle)
  await expect(page.locator('.activity-list > li')).toHaveCount(1)

  await page.goto('http://127.0.0.1:5174/assignments/new')
  await choose(page, 'assignment-work', 'live-br-alloc-1')
  await choose(page, 'assignment-volunteer', 'live-vol-1')
  await choose(page, 'assignment-supervisor', 'live-sup-1')
  await choose(page, 'assignment-facility', 'live-fac-1')
  await page.locator('#assignment-start').fill('2026-12-06')
  await page.locator('#assignment-end').fill('2026-12-12')
  await page.locator('#assignment-reason').fill('Live scheduled coverage')
  await page.getByRole('button', { name: c.reviewButton, exact: true }).click()
  await page.locator('#assignment-confirm').check()
  await page.getByRole('button', { name: c.scheduleButton, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.scheduleButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()
  expect(postKeys[0]).toBeTruthy()
  expect(postKeys[1]).toBe(postKeys[0])

  // Verify live ASSIGN-03 detail, /impact and ASSIGN-04 PUT /assignments/:id retry
  await page.route('**/assignments/live-assign-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    const current = storedAssignments[0]!
    const detailPayload = {
      ownerId: actor.id,
      complete: true,
      generatedAt: '2026-12-01T09:20:00Z',
      conflictPolicy: 'WARN_ALLOW',
      record: current,
      impact: {
        ownerId: actor.id,
        assignmentId: current.id,
        version: current.version,
        branchTarget: 2,
        branchAssigned: 1,
        activityStartDate: '2026-12-05',
        branchDueDate: '2026-12-20',
        activityState: 'OPEN',
        branchState: 'ASSIGNED',
        submittedAttendance: 0,
        pendingAttendance: 0,
        verifiedAttendance: 0,
        rejectedAttendance: 0,
        activeConflicts: [],
      },
      attendance: [],
      supervisors: [{ id: 'live-sup-1', name: 'Live Supervisor', branchIds: ['live-branch-a'] }],
      facilities: [{ id: 'live-fac-1', branchId: 'live-branch-a', name: 'Live Clinic Room', state: 'ACTIVE' }],
    }
    if (r.request().method() === 'GET') return r.fulfill({ json: { success: true, data: detailPayload } })
    const body = r.request().postDataJSON()
    const updated = {
      ...current,
      supervisorId: body.supervisorId,
      supervisorName: body.supervisorId ? 'Live Supervisor' : null,
      historicalSupervisorIds: current.supervisorId ? [current.supervisorId] : [],
      state: body.state,
      needsSupervisor: body.state === 'ACTIVE' && body.supervisorId === null,
      version: current.version + 1,
      updatedAt: '2026-12-01T09:25:00Z',
      history: [
        ...current.history,
        {
          id: 'h-2',
          actorId: actor.id,
          actor: actor.display_name,
          at: '2026-12-01T09:25:00Z',
          action: (body.state === 'TERMINATED' ? 'TERMINATE' : body.state === 'COMPLETED' ? 'COMPLETE' : 'UPDATE') as AssignmentRecord['history'][number]['action'],
          reason: body.reason,
          before: {
            facilityId: current.facilityId,
            facilityName: current.facilityName,
            supervisorId: current.supervisorId,
            supervisorName: current.supervisorName,
            startDate: current.startDate,
            endDate: current.endDate,
            state: current.state,
          },
          after: {
            facilityId: body.facilityId,
            facilityName: body.facilityId ? 'Live Clinic Room' : null,
            supervisorId: body.supervisorId,
            supervisorName: body.supervisorId ? 'Live Supervisor' : null,
            startDate: body.startDate,
            endDate: body.endDate,
            state: body.state,
          },
        },
      ],
    }
    storedAssignments = [updated]
    return r.fulfill({ json: { success: true, data: { detail: { ...detailPayload, record: updated, impact: { ...detailPayload.impact, version: updated.version } }, replayed: false } } })
  })
  await page.route('**/assignments/live-assign-1/impact', r => {
    const current = storedAssignments[0]!
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          assignmentId: current.id,
          version: current.version,
          branchTarget: 2,
          branchAssigned: 1,
          activityStartDate: '2026-12-05',
          branchDueDate: '2026-12-20',
          activityState: 'OPEN',
          branchState: 'ASSIGNED',
          submittedAttendance: 0,
          pendingAttendance: 0,
          verifiedAttendance: 0,
          rejectedAttendance: 0,
          activeConflicts: [],
        },
      },
    })
  })

  await page.getByRole('link', { name: c.openAssignment, exact: true }).click()
  await expect(page.locator('#assignments-heading')).toHaveText(c.detailHeading)
  await page.getByRole('link', { name: c.editAction, exact: true }).click()
  await expect(page.locator('#assignments-heading')).toHaveText(c.editHeading)
  await page.locator('#assignment-state-TERMINATED').check()
  await page.locator('#assignment-edit-reason').fill('End live assignment early')
  await page.locator('#assignment-edit-confirm').check()
  await page.getByRole('button', { name: c.saveEditButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.editedHeading, exact: true })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
