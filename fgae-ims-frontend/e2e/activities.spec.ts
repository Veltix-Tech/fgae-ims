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
  test(`activity list, detail, edit, create and branch allocation workflows stay accessible (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const c = activityCopy[locale]
    const t = locale === 'en' ? en : am
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)
    await login(page, 'super.admin@example.test', locale)

    await page.goto('/activities')
    await expect(page.locator('.activity-list > li')).toHaveCount(5)
    await expect(page.locator('.activity-title-link')).toHaveCount(5)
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

    // ACT-03: open activity detail & check people/attendance accordions
    await page.getByRole('link', { name: 'Community outreach', exact: true }).click()
    await expect(page).toHaveURL(/\/activities\/synthetic-work-outreach$/)
    await expect(page.getByRole('heading', { name: 'Community outreach', exact: true })).toBeVisible()
    await responsive(page, `activity-detail-${locale}`)
    await page.getByRole('button', { name: c.peopleSection, exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Demo 8', exact: true })).toBeVisible()
    await page.getByRole('button', { name: c.attendanceSection, exact: true }).click()
    await expect(page.locator('#activity-attendance-panel')).toContainText(c.evidenceYes)

    // ACT-04: edit activity, test completion dependency block, save and inspect audit diff
    await page.getByRole('link', { name: c.editActivity, exact: true }).click()
    await expect(page).toHaveURL(/\/activities\/synthetic-work-outreach\/edit$/)
    await expect(page.locator('#activity-project')).toBeDisabled()
    await responsive(page, `activity-edit-${locale}`)

    await choose(page, 'activity-state', 'COMPLETED')
    await expect(page.getByText(c.completeBlocked, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: c.reviewChanges, exact: true })).toBeDisabled()
    await choose(page, 'activity-state', 'IN_PROGRESS')

    await page.locator('#activity-title').fill(`Community outreach Q4 ${locale}`)
    await page.locator('#activity-expected').fill('5')
    await page.locator('#activity-reason').fill('Approved Q4 capacity update')
    await page.getByRole('button', { name: c.reviewChanges, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.reviewEditTitle, exact: true })).toBeVisible()
    await page.getByRole('button', { name: c.before, exact: true }).click()
    await page.locator('#activity-confirm').check()
    await page.getByRole('button', { name: c.saveChanges, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.updated, exact: true })).toBeVisible()
    await page.getByRole('link', { name: c.viewActivity, exact: true }).click()
    await expect(page.getByRole('heading', { name: `Community outreach Q4 ${locale}`, exact: true })).toBeVisible()
    await page.getByRole('button', { name: c.historySection, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.auditUPDATE, exact: true })).toBeVisible()

    // ALLOC-01: allocate incoming area work to Demo branch A
    await page.goto('/activities/synthetic-work-incoming')
    await page.getByRole('link', { name: c.allocateWork, exact: true }).click()
    await expect(page).toHaveURL(/\/activities\/synthetic-work-incoming\/allocate$/)
    await responsive(page, `activity-allocate-${locale}`)
    await page.locator('#branch-alloc-due-0').fill('2026-12-01')
    await page.locator('#allocate-reason').fill('Confirmed Demo branch A schedule')
    await page.getByRole('button', { name: c.reviewAllocation, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.reviewAllocateTitle, exact: true })).toBeVisible()
    await page.locator('#allocate-confirm').check()
    await page.getByRole('button', { name: c.saveAllocation, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.allocatedSaved, exact: true })).toBeVisible()
    await page.locator('.project-open').click()
    await expect(page.locator('#activity-allocations-panel')).toContainText('Demo branch A')
    await page.getByRole('button', { name: c.historySection, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.auditALLOCATE, exact: true })).toBeVisible()

    // ACT-02: create new activity and verify persistence
    await page.goto('/activities/new')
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

    await page.getByRole('link', { name: c.viewActivity, exact: true }).click()
    await expect(page.getByRole('heading', { name: `Youth wellness clinic ${locale}`, exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: `Youth wellness clinic ${locale}`, exact: true })).toBeVisible()

    if (locale === 'am') {
      expect(await page.locator('main').innerText()).not.toContain('።')
    }
  })
}

test('J04 scope isolation, downstream cancellation ack, dirty guards and returnTo recovery', async ({ page }) => {
  test.setTimeout(180000)
  const c = activityCopy.en

  // Seed second active branch in Demo area A and create a multi-area activity as Super Admin
  await login(page, 'super.admin@example.test')
  await page.evaluate(() => {
    const key = 'fgae.synthetic.areas.v1'
    const current = JSON.parse(localStorage.getItem(key) ?? '{"areas":[],"branches":[],"receipts":{}}')
    current.branches = [
      ...(current.branches ?? []),
      {
        id: 'synthetic-branch-a2',
        areaId: 'fictional-area-a',
        name: 'East branch A',
        code: 'BR-A2',
        description: 'Second Demo area A branch',
        state: 'ACTIVE',
        version: 1,
        createdAt: '2026-11-10T08:00:00Z',
        history: [],
      },
    ]
    localStorage.setItem(key, JSON.stringify(current))
  })

  await page.goto('/activities/new')
  await page.locator('#activity-title').fill('Mobile youth outreach')
  await page.locator('#activity-code').fill('MYO-01')
  await choose(page, 'activity-project', 'fictional-project-a')
  await page.locator('#activity-startDate').fill('2026-12-06')
  await page.locator('#activity-endDate').fill('2026-12-19')
  await page.locator('#activity-location').fill('Local outreach tent')
  await page.locator('#activity-expected').fill('8')
  await page.locator('#activity-purpose').fill('Coordinate mobile youth outreach across multiple areas.')
  await choose(page, 'allocation-area-0', 'fictional-area-a')
  await page.locator('#allocation-target-0').fill('5')
  await page.locator('#allocation-due-0').fill('2026-12-18')
  await page.getByRole('button', { name: c.addAllocation, exact: true }).click()
  await choose(page, 'allocation-area-1', 'fictional-area-b')
  await page.locator('#allocation-target-1').fill('3')
  await page.locator('#allocation-due-1').fill('2026-12-19')
  await page.locator('#activity-reason').fill('Approved December expansion')
  await page.getByRole('button', { name: c.review, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: c.save, exact: true }).click()
  await page.getByRole('link', { name: c.viewActivity, exact: true }).click()
  const activityUrl = new URL(page.url()).pathname

  // Area Manager A: sees only Area A, no Edit button, distributes 5 across Demo branch A (3) & East branch A (2)
  await login(page, 'area.manager@example.test')
  await page.goto(activityUrl)
  await expect(page.getByRole('link', { name: c.editActivity, exact: true })).toHaveCount(0)
  await expect(page.locator('#activity-allocations-panel')).toContainText('Demo area A')
  await expect(page.locator('#activity-allocations-panel')).not.toContainText('Demo area B')
  await page.goto(`${activityUrl}/edit`)
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await page.goto(`${activityUrl}/allocate`)
  await choose(page, 'branch-alloc-branch-0', 'fictional-branch-a')
  await page.locator('#branch-alloc-target-0').fill('3')
  await page.locator('#branch-alloc-due-0').fill('2026-12-15')
  await page.getByRole('button', { name: c.addBranchAllocation, exact: true }).click()
  await choose(page, 'branch-alloc-branch-1', 'synthetic-branch-a2')
  await page.locator('#branch-alloc-target-1').fill('2')
  await page.locator('#branch-alloc-due-1').fill('2026-12-18')
  await page.locator('#allocate-reason').fill('Split Area A allocation between two branches')
  await page.getByRole('button', { name: c.reviewAllocation, exact: true }).click()
  await page.locator('#allocate-confirm').check()
  await page.getByRole('button', { name: c.saveAllocation, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.allocatedSaved, exact: true })).toBeVisible()

  // Branch Manager A: sees ONLY Demo branch A (3), neither East branch A nor Area B, and cannot edit or allocate
  await login(page, 'branch.manager@example.test')
  await page.goto(activityUrl)
  await expect(page.locator('#activity-allocations-panel')).toContainText('Demo branch A')
  await expect(page.locator('#activity-allocations-panel')).not.toContainText('East branch A')
  await expect(page.locator('#activity-allocations-panel')).not.toContainText('Demo area B')
  await expect(page.getByRole('link', { name: c.allocateWork, exact: true })).toHaveCount(0)
  await page.goto(`${activityUrl}/allocate`)
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Volunteer: self-scoped only
  await login(page, 'volunteer@example.test')
  await page.goto('/activities/synthetic-work-outreach')
  await page.getByRole('button', { name: c.peopleSection, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Demo 8', exact: true })).toBeVisible()
  await page.goto('/activities/synthetic-work-education')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // HR denied
  await login(page, 'hr@example.test')
  await page.goto('/activities')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Super Admin tests downstream cancellation acknowledgment & closed allocation lock
  await login(page, 'super.admin@example.test')
  await page.goto(`${activityUrl}/edit`)
  await choose(page, 'activity-state', 'CANCELLED')
  await expect(page.getByRole('heading', { name: c.cancelDownstreamTitle, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: c.reviewChanges, exact: true })).toBeDisabled()
  await page.locator('#activity-cancel-ack').check()
  await page.locator('#activity-reason').fill('Cancelled after branch allocation with audit preservation')
  await page.getByRole('button', { name: c.reviewChanges, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: c.saveChanges, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.updated, exact: true })).toBeVisible()
  await page.goto(`${activityUrl}/allocate`)
  await expect(page.getByRole('alert')).toContainText(c.allocClosed)

  // Dirty form guard + session expiration returnTo on edit & allocate
  await page.goto('/activities/synthetic-work-outreach/edit')
  await page.locator('#activity-title').fill('Unsaved edit guard')
  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.backActivity, exact: true }).first().click()
  await expect(page.locator('#activity-title')).toHaveValue('Unsaved edit guard')

  await page.evaluate(() => { sessionStorage.clear(); window.dispatchEvent(new Event('focus')) })
  await expect(page.locator('#activity-title')).toHaveCount(0)
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/returnTo=%2Factivities%2Fsynthetic-work-outreach%2Fedit/)

  await login(page, 'area.manager@example.test')
  await page.goto('/activities/synthetic-work-incoming/allocate')
  await expect(page.locator('#allocate-reason')).toBeVisible()
  await page.evaluate(() => { sessionStorage.clear(); window.dispatchEvent(new Event('focus')) })
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/returnTo=%2Factivities%2Fsynthetic-work-incoming%2Fallocate/)
})

test('live activities detail, update and branch allocation retry with same idempotency keys and reject invalid DTOs', async ({ page }) => {
  test.setTimeout(120000)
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
  const branches = [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', state: 'ACTIVE' }]
  const projects = [{ id: 'live-proj-a', code: 'LP-01', name: 'Live Project', startDate: '2026-12-01', endDate: '2026-12-31', state: 'ACTIVE' }]

  let storedRecord = {
    id: 'live-act-1',
    code: 'LIVE-ACT-1',
    title: 'Live Clinic Outreach',
    purpose: 'Live activity outreach work.',
    projectId: 'live-proj-a',
    projectName: 'Live Project',
    startDate: '2026-12-05',
    endDate: '2026-12-20',
    locationRequirement: 'Live community point',
    skills: '',
    expectedParticipants: 4,
    state: 'OPEN',
    version: 1,
    createdAt: '2026-12-01T09:00:00Z',
    allocations: [
      {
        id: 'live-alloc-1',
        areaId: 'live-area-a',
        areaName: 'Live Area A',
        branchId: null as string | null,
        branchName: null as string | null,
        target: 4,
        assigned: 0,
        dueDate: '2026-12-18',
        state: 'ASSIGNED',
        needsBranchAllocation: true,
        volunteerIds: [],
        supervisorIds: [],
        branchAllocations: [] as Record<string, unknown>[],
      },
    ],
    history: [{ id: 'hist-1', actorId: actor.id, actor: actor.display_name, at: '2026-12-01T09:00:00Z', reason: 'Initial creation', action: 'CREATE' }],
  }
  const impactData = () => ({
    ownerId: actor.id,
    activityId: storedRecord.id,
    version: storedRecord.version,
    areaAllocations: 1,
    branchAllocations: storedRecord.allocations[0]!.branchAllocations.length,
    activeAssignments: 0,
    totalAssignments: 0,
    submittedAttendance: 0,
    pendingAttendance: 0,
    verifiedAttendance: 0,
    rejectedAttendance: 0,
    minBranchDueDate: null,
    maxBranchDueDate: null,
    areaImpacts: [{ areaId: 'live-area-a', branchAllocations: storedRecord.allocations[0]!.branchAllocations.length, branchTargetSum: 0, assignedSum: 0, minBranchDueDate: null, maxBranchDueDate: null }],
    branchImpacts: [],
  })
  const detailData = () => ({
    ownerId: actor.id,
    complete: true,
    generatedAt: '2026-12-01T09:30:00Z',
    areas,
    branches,
    projects,
    record: storedRecord,
    people: [],
    attendance: [],
    impact: impactData(),
  })

  let complete = false
  let putAttempts = 0
  let allocAttempts = 0
  const editKeys: string[] = []
  const allocKeys: string[] = []

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'token' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/activities', r => r.request().isNavigationRequest() ? r.continue() : r.fulfill({ json: { success: true, data: { ownerId: actor.id, complete: true, generatedAt: '2026-12-01T09:00:00Z', areas, projects, records: [storedRecord] } } }))
  await page.route('**/activities/live-act-1/impact', r => r.fulfill({ json: { success: true, data: impactData() } }))
  await page.route('**/activities/live-act-1/allocate', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    const body = r.request().postDataJSON()
    allocKeys.push(r.request().headers()['idempotency-key']!)
    allocAttempts++
    if (allocAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const nextBranches = body.branches.map((b: { branchId: string; target: number; dueDate: string }, idx: number) => ({
      id: `live-branch-alloc-${idx + 1}`,
      areaAllocationId: 'live-alloc-1',
      areaId: body.areaId,
      branchId: b.branchId,
      branchName: 'Live Branch A',
      target: b.target,
      assigned: 0,
      dueDate: b.dueDate,
      state: 'ASSIGNED',
      volunteerIds: [],
      supervisorIds: [],
      attendanceCount: 0,
      pendingAttendanceCount: 0,
    }))
    storedRecord = {
      ...storedRecord,
      version: storedRecord.version + 1,
      allocations: [{
        ...storedRecord.allocations[0]!,
        branchId: nextBranches[0].branchId,
        branchName: 'Live Branch A',
        needsBranchAllocation: false,
        branchAllocations: nextBranches,
      }],
      history: [...storedRecord.history, { id: 'hist-3', actorId: actor.id, actor: actor.display_name, at: '2026-12-01T11:00:00Z', reason: body.reason, action: 'ALLOCATE', areaId: body.areaId, branchBefore: [], branchAfter: body.branches.map((b: { branchId: string; target: number; dueDate: string }) => ({ areaId: body.areaId, ...b })) }] as typeof storedRecord.history,
    }
    return r.fulfill({ json: { success: true, data: { detail: detailData(), replayed: false } } })
  })
  await page.route('**/activities/live-act-1', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'GET') {
      return r.fulfill({ json: { success: true, data: { ...detailData(), complete } } })
    }
    const body = r.request().postDataJSON()
    editKeys.push(r.request().headers()['idempotency-key']!)
    putAttempts++
    if (putAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const before = {
      code: storedRecord.code,
      title: storedRecord.title,
      purpose: storedRecord.purpose,
      projectId: storedRecord.projectId,
      startDate: storedRecord.startDate,
      endDate: storedRecord.endDate,
      locationRequirement: storedRecord.locationRequirement,
      skills: storedRecord.skills,
      expectedParticipants: storedRecord.expectedParticipants,
      state: storedRecord.state,
      allocations: storedRecord.allocations.map(a => ({ areaId: a.areaId, target: a.target, dueDate: a.dueDate })),
    }
    const after = {
      code: body.code,
      title: body.title,
      purpose: body.purpose,
      projectId: body.projectId,
      startDate: body.startDate,
      endDate: body.endDate,
      locationRequirement: body.locationRequirement,
      skills: body.skills,
      expectedParticipants: body.expectedParticipants,
      state: body.state,
      allocations: body.allocations,
    }
    storedRecord = {
      ...storedRecord,
      ...after,
      version: storedRecord.version + 1,
      allocations: [{ ...storedRecord.allocations[0]!, target: body.allocations[0].target, dueDate: body.allocations[0].dueDate }],
      history: [...storedRecord.history, { id: 'hist-2', actorId: actor.id, actor: actor.display_name, at: '2026-12-01T10:00:00Z', reason: body.reason, action: 'UPDATE', before, after }] as typeof storedRecord.history,
    }
    return r.fulfill({ json: { success: true, data: { detail: detailData(), replayed: false } } })
  })

  await page.goto('http://127.0.0.1:5174/activities/live-act-1/edit')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  complete = true
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()

  await page.locator('#activity-title').fill('Live Clinic Updated')
  await page.locator('#activity-reason').fill('Approved live activity edit')
  await page.getByRole('button', { name: c.reviewChanges, exact: true }).click()
  await page.locator('#activity-confirm').check()
  await page.getByRole('button', { name: c.saveChanges, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.saveChanges, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.updated, exact: true })).toBeVisible()
  expect(editKeys[0]).toBeTruthy()
  expect(editKeys[1]).toBe(editKeys[0])

  await page.goto('http://127.0.0.1:5174/activities/live-act-1/allocate')
  await page.locator('#allocate-reason').fill('Live branch rollout')
  await page.getByRole('button', { name: c.reviewAllocation, exact: true }).click()
  await page.locator('#allocate-confirm').check()
  await page.getByRole('button', { name: c.saveAllocation, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.saveAllocation, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.allocatedSaved, exact: true })).toBeVisible()
  expect(allocKeys[0]).toBeTruthy()
  expect(allocKeys[1]).toBe(allocKeys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
