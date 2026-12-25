import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { assignmentCopy } from '../src/features/assignments/copy'
import { attendanceCopy } from '../src/features/attendance/copy'
import type { AttendanceRecord } from '../src/services/contracts/attendance'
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
  test(`ATT-01 attendance queue, location-denied flags and drawer accessibility (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = attendanceCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)
    await login(page, 'super.admin@example.test', locale)

    await page.goto('/attendance')
    await expect(page.locator('#attendance-heading')).toHaveText(c.title)
    await expect(page.locator('.activity-list > li')).toHaveCount(2)
    await expect(page.locator('.activity-list')).not.toContainText('GPS')
    await expect(page.getByRole('button', { name: new RegExp(`^${c.approveAction}:`) }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: new RegExp(`^${c.rejectAction}:`) }).first()).toBeVisible()
    await responsive(page, `attendance-${locale}`)

    // Expand attendance-1 secondary details panel and verify Axe WCAG 2.2 AA
    await page.locator('.activity-detail-toggle').first().click()
    await page.evaluate(async () => {
      await Promise.all(
        document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})),
      )
    })
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
    await expect(page.locator('#attendance-detail-attendance-1-panel')).toContainText(c.locationLabel)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `docs/screenshots/attendance-open-${locale}-1440.png`, fullPage: true, animations: 'disabled' })

    // URL-persisted filters (Location unavailable/denied)
    await page.locator('#attendance-filters-toggle').click()
    await choose(page, 'attendance-flag-filter', 'location-issue')
    await expect(page.locator('.activity-list > li')).toHaveCount(1)
    await expect(page).toHaveURL(/flag=location-issue/)

    // Inspect ATT-02 (/attendance/new), ATT-03 (/attendance/:id) and ATT-04 (/attendance/:id/edit) accessibility across widths
    await page.goto('/attendance/new')
    await expect(page.locator('#attendance-heading')).toHaveText(c.createHeading)
    await responsive(page, `attendance-create-${locale}`)

    await page.goto('/attendance/attendance-1')
    await expect(page.locator('#attendance-heading')).toHaveText(c.detailHeading)
    await responsive(page, `attendance-detail-${locale}`)

    await page.goto('/attendance/attendance-1/edit')
    await expect(page.locator('#attendance-heading')).toHaveText(c.editHeading)
    await responsive(page, `attendance-edit-${locale}`)
  })
}

test('ATT-02, ATT-03 and ATT-04 complete J05 submit, denied location, reject, resubmit, approve and verified correction', async ({ page }) => {
  test.setTimeout(180000)
  const ac = assignmentCopy.en
  const c = attendanceCopy.en

  // Branch Manager assigns Field Supervisor Demo 6 to assignment-1 first
  await login(page, 'branch.manager@example.test')
  await page.goto('/assignments/assignment-1/edit')
  await choose(page, 'assignment-edit-supervisor', 'fictional-person-5')
  await page.locator('#assignment-edit-reason').fill('Route submitted clinic attendance to Demo 6')
  await page.getByRole('button', { name: ac.saveEditButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: ac.editedHeading, exact: true })).toBeVisible()

  // Volunteer signs in and opens ATT-02 via /attendance CTA, using mocked denied geolocation permission
  await page.addInitScript(() => {
    const geo = {
      getCurrentPosition: (_ok: unknown, fail: (err: { code: number; message: string }) => void) =>
        fail({ code: 1, message: 'User denied Geolocation' }),
    }
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo })
  })
  await login(page, 'volunteer@example.test')
  await page.goto('/attendance')
  await page.getByRole('link', { name: c.createAction, exact: true }).click()
  await expect(page).toHaveURL(/\/attendance\/new$/)

  // Duplicate date hint when selecting already-submitted 2026-11-17, then open date 2026-11-18
  await page.locator('#att-date').fill('2026-11-17')
  await expect(page.locator('.field-error')).toContainText(c.duplicateDateHint)
  await page.locator('#att-date').fill('2026-11-18')
  await page.locator('#att-location-check').click()
  await expect(page.getByText(c.locDENIED)).toBeVisible()

  // Denied location requires check-in note; verify validation error then fix + upload evidence PDF
  await page.locator('#att-checkin').fill('08:30')
  await page.locator('#att-checkout').fill('12:30')
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.locator('#attendance-submit-error')).toContainText(c.locationNoteError)

  await page.locator('#att-location-note').fill('Browser location denied; physical sign-in sheet attached.')
  await page.locator('#att-evidence-file').setInputFiles({
    name: 'outreach-log-nov18.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%test\n'),
  })
  await expect(page.locator('#att-evidence-label')).toHaveValue('outreach-log-nov18.pdf')
  await page.locator('#att-notes').fill('Home health visits across kebele 03.')
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.submittedHeading, exact: true })).toBeVisible()

  await page.getByRole('link', { name: c.openRecord, exact: true }).click()
  await expect(page).toHaveURL(/\/attendance\/synthetic-attendance-/)
  const newUrl = page.url()

  // Field Supervisor signs in, opens the new ATT-03 detail page and rejects with required reason
  await login(page, 'field.supervisor@example.test')
  await page.goto(newUrl)
  await page.getByRole('button', { name: c.rejectAction, exact: true }).click()
  await page.locator('textarea[id^="att-reason-"]').fill('Please specify exact household visit completion time.')
  await page.getByRole('button', { name: c.submitReject, exact: true }).click()
  await expect(page.locator('.project-heading')).toContainText(c.REJECTED)

  // Volunteer returns, sees rejection banner on ATT-03, clicks Correct and resubmit -> ATT-04
  await login(page, 'volunteer@example.test')
  await page.goto(newUrl)
  await expect(page.locator('.activity-cancel-warning')).toContainText('Please specify exact household visit completion time.')
  await page.getByRole('link', { name: c.resubmitAction, exact: true }).click()
  await expect(page).toHaveURL(/\/edit$/)

  // Dirty guard prompt when attempting to leave mid-correction
  await page.locator('#att-edit-checkout').fill('13:15')
  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.cancelAction, exact: true }).click()
  await expect(page).toHaveURL(/\/edit$/)

  await page.locator('#attendance-correction-reason').fill('Updated checkout time to 13:15 per household register.')
  await page.getByRole('button', { name: c.resubmitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.updatedHeading, exact: true })).toBeVisible()

  // Field Supervisor approves the resubmitted record directly on ATT-03, then Volunteer checks ATT-04 verified confirm
  await login(page, 'field.supervisor@example.test')
  await page.goto(newUrl)
  await page.getByRole('button', { name: c.approveAction, exact: true }).click()
  await expect(page.locator('.project-heading')).toContainText(c.VERIFIED)

  await login(page, 'volunteer@example.test')
  await page.goto(`${newUrl}/edit`)
  await expect(page.locator('.activity-cancel-warning')).toContainText(c.verifiedCorrectionTitle)
  await page.locator('#att-edit-notes').fill('Added final visit count note.')
  await page.locator('#attendance-correction-reason').fill('Added total visit count.')
  await page.getByRole('button', { name: c.saveEditButton, exact: true }).click()
  await expect(page.locator('#attendance-edit-error')).toContainText(c.verifiedConfirmError)
  await page.locator('#attendance-edit-confirm').check()
  await page.getByRole('button', { name: c.saveEditButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.updatedHeading, exact: true })).toBeVisible()

  // Denied roles cannot submit on ATT-02 or edit on ATT-04; returnTo recovers /attendance/new
  await login(page, 'hr@example.test')
  await page.goto('/attendance/new')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  await page.goto('/sign-in')
  await page.getByRole('button', { name: en.signOut, exact: true }).click()
  await page.goto('/attendance/new')
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fattendance%2Fnew/)
  await page.locator('#email').fill('volunteer@example.test')
  await page.locator('#password').fill('Demo-only-2026!')
  await page.getByRole('button', { name: en.signIn, exact: true }).click()
  await expect(page).toHaveURL(/\/attendance\/new$/)
})

test('J05 Field Supervisor attendance rejection, stale version conflict and read-only enforcement', async ({ page }) => {
  test.setTimeout(180000)
  const ac = assignmentCopy.en
  const c = attendanceCopy.en

  // Branch Manager opens ASSIGN-04 on assignment-1 and assigns Field Supervisor (Demo 6) in one step
  await login(page, 'branch.manager@example.test')
  await page.goto('/assignments/assignment-1/edit')
  await choose(page, 'assignment-edit-supervisor', 'fictional-person-5')
  await page.locator('#assignment-edit-reason').fill('Route pending clinic attendance to Demo 6')
  await page.getByRole('button', { name: ac.saveEditButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: ac.editedHeading, exact: true })).toBeVisible()

  // Follow View attendance link -> pre-filtered by assignment-1
  await page.getByRole('link', { name: ac.viewAttendanceLink, exact: true }).click()
  await expect(page).toHaveURL(/\/attendance\?assignment=assignment-1/)
  await expect(page.locator('.activity-list > li')).toHaveCount(1)

  // Field Supervisor signs in and rejects attendance-1 directly from row actions without opening Details
  await login(page, 'field.supervisor@example.test')
  await page.goto('/attendance')
  await expect(page.locator('.activity-list > li')).toHaveCount(2)
  await page.getByRole('button', { name: new RegExp(`^${c.rejectAction}:`) }).first().click()
  await page.getByRole('button', { name: c.submitReject, exact: true }).click()
  await expect(page.locator('#att-err-attendance-1')).toContainText(c.reasonRequiredError)

  await page.locator('#att-reason-attendance-1').fill('Clinic sign-in sheet lacks supervisor signature.')
  await page.getByRole('button', { name: c.submitReject, exact: true }).click()
  await expect(page.locator('.activity-list > li').first()).toContainText(c.decisionSaved)
  await expect(page.locator('.activity-list > li').first()).toContainText(c.REJECTED)

  // Reload /attendance and check Volunteer view separates submitted (2) from verified (1) & rejected (1)
  await login(page, 'volunteer@example.test')
  await page.goto('/attendance')
  await expect(page.locator('.activity-metrics')).toContainText('1 (50%)')
  await expect(page.locator('.attendance-quick-review')).toHaveCount(0)
  await expect(page.getByRole('button', { name: new RegExp(`^${c.approveAction}:`) })).toHaveCount(0)

  // Denied roles redirected or blocked cleanly
  await login(page, 'hr@example.test')
  await page.goto('/attendance')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
})

test('ATT-01 live adapter retries PATCH /volunteer-attendance/{id}/verify and surfaces stale CONFLICT without mock fallback', async ({ page }) => {
  const c = attendanceCopy.en
  const actor = {
    id: 'live-sup-1',
    display_name: 'Live Supervisor',
    email: 'live.sup@example.test',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'FIELD_SUPERVISOR', scope: { kind: 'supervision', id: 'live-sup-1' } }],
  }

  let attRecord: AttendanceRecord = {
    id: 'live-att-1',
    assignmentId: 'live-assign-1',
    activityId: 'live-act-1',
    activityCode: 'LIVE-ACT-1',
    activityTitle: 'Live Clinic Outreach',
    projectId: null,
    projectName: null,
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    facilityId: 'live-fac-1',
    facilityName: 'Live Clinic Room',
    volunteerId: 'live-vol-1',
    volunteerName: 'Live Volunteer',
    assignmentState: 'ACTIVE',
    assignmentSupervisorId: 'live-sup-1',
    assignmentSupervisorName: 'Live Supervisor',
    historicalSupervisorIds: [],
    date: '2026-12-06',
    checkInTime: '08:30',
    checkOutTime: '13:00',
    attendance: 'PRESENT',
    verification: 'PENDING',
    evidence: true,
    evidenceLabel: 'Clinic register',
    locationState: 'DENIED',
    locationNote: 'Submitted without automatic location; paper log uploaded.',
    notes: 'Completed live clinic coverage.',
    reviewedById: null,
    reviewedByName: null,
    reviewedAt: null,
    decisionReason: null,
    overrideByAdmin: false,
    canReview: true,
    version: 1,
    submittedAt: '2026-12-06T13:15:00Z',
    updatedAt: '2026-12-06T13:15:00Z',
    history: [
      { id: 'h-att-1', actorId: 'live-vol-1', actor: 'Live Volunteer', at: '2026-12-06T13:15:00Z', action: 'SUBMIT', verification: 'PENDING', reason: null },
    ],
  }

  let loadFail = true
  let verifyAttempts = 0
  const keys: string[] = []

  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'token' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  // Live ATT-02 submit + retry keeping identical idempotency key, then ATT-04 update conflict recovery
  await page.route('**/volunteer-attendance/context', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          generatedAt: '2026-12-06T14:20:00Z',
          assignments: [
            {
              id: 'live-assign-1',
              activityId: 'live-act-1',
              activityCode: 'LIVE-ACT-1',
              activityTitle: 'Live Clinic Outreach',
              projectId: null,
              projectName: null,
              areaId: 'live-area-a',
              areaName: 'Live Area A',
              branchId: 'live-branch-a',
              branchName: 'Live Branch A',
              facilityId: 'live-fac-1',
              facilityName: 'Live Clinic Room',
              volunteerId: actor.id,
              volunteerName: 'Live Volunteer',
              supervisorId: 'live-sup-1',
              supervisorName: 'Live Supervisor',
              startDate: '2026-12-05',
              endDate: '2026-12-20',
              existingDates: ['2026-12-06'],
            },
          ],
        },
      },
    })
  })
  let postAttempts = 0
  const postKeys: string[] = []
  await page.route('**/volunteer-attendance', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'POST') {
      const body = r.request().postDataJSON()
      postKeys.push(r.request().headers()['idempotency-key']!)
      postAttempts++
      if (postAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      const created: AttendanceRecord = {
        ...attRecord,
        id: 'live-att-2',
        volunteerId: actor.id,
        volunteerName: 'Live Volunteer',
        date: body.date,
        checkInTime: body.checkInTime,
        checkOutTime: body.checkOutTime,
        attendance: body.attendance,
        verification: 'PENDING',
        evidence: body.evidence,
        evidenceLabel: body.evidenceLabel,
        locationState: body.locationState,
        locationNote: body.locationNote,
        notes: body.notes,
        reviewedById: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionReason: null,
        canReview: true,
        version: 1,
        submittedAt: '2026-12-07T13:00:00Z',
        updatedAt: '2026-12-07T13:00:00Z',
        history: [
          { id: 'h-att-live-1', actorId: actor.id, actor: actor.display_name, at: '2026-12-07T13:00:00Z', action: 'SUBMIT', verification: 'PENDING', reason: body.notes || null },
        ],
      }
      attRecord = created
      return r.fulfill({
        json: {
          success: true,
          data: {
            record: created,
            snapshot: {
              ownerId: actor.id,
              complete: true,
              generatedAt: '2026-12-07T13:00:00Z',
              variant: 'supervisor',
              branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A' }],
              records: [created],
            },
            replayed: false,
          },
        },
      })
    }
    if (loadFail) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          complete: true,
          generatedAt: '2026-12-06T14:00:00Z',
          variant: 'supervisor',
          branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A' }],
          records: [attRecord],
        },
      },
    })
  })
  await page.route('**/volunteer-attendance/live-att-2', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'PUT') {
      const body = r.request().postDataJSON()
      attRecord = {
        ...attRecord,
        notes: body.notes,
        version: attRecord.version + 1,
        updatedAt: '2026-12-07T14:00:00Z',
        history: [
          ...attRecord.history,
          { id: 'h-att-live-2', actorId: actor.id, actor: actor.display_name, at: '2026-12-07T14:00:00Z', action: 'CORRECT', verification: 'PENDING', reason: body.correctionReason || null },
        ],
      }
      return r.fulfill({
        json: {
          success: true,
          data: {
            record: attRecord,
            snapshot: {
              ownerId: actor.id,
              complete: true,
              generatedAt: '2026-12-07T14:00:00Z',
              variant: 'supervisor',
              branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A' }],
              records: [attRecord],
            },
            replayed: false,
          },
        },
      })
    }
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          generatedAt: '2026-12-07T13:05:00Z',
          record: attRecord,
          startDate: '2026-12-05',
          endDate: '2026-12-20',
          existingDates: ['2026-12-06'],
          canEdit: true,
        },
      },
    })
  })
  await page.route('**/volunteer-attendance/live-att-1/verify', r => {
    const body = r.request().postDataJSON()
    keys.push(r.request().headers()['idempotency-key']!)
    verifyAttempts++
    if (verifyAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    if (verifyAttempts === 2) return r.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    attRecord = {
      ...attRecord,
      verification: body.decision,
      reviewedById: actor.id,
      reviewedByName: actor.display_name,
      reviewedAt: '2026-12-06T14:10:00Z',
      decisionReason: body.reason || null,
      canReview: false,
      version: attRecord.version + 1,
      updatedAt: '2026-12-06T14:10:00Z',
      history: [
        ...attRecord.history,
        { id: 'h-att-2', actorId: actor.id, actor: actor.display_name, at: '2026-12-06T14:10:00Z', action: 'VERIFY', verification: body.decision, reason: body.reason || null },
      ],
    }
    return r.fulfill({
      json: {
        success: true,
        data: {
          record: attRecord,
          snapshot: {
            ownerId: actor.id,
            complete: true,
            generatedAt: '2026-12-06T14:10:00Z',
            variant: 'supervisor',
            branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A' }],
            records: [attRecord],
          },
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/attendance')
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  loadFail = false
  await page.getByRole('button', { name: en.appRetry, exact: true }).click()
  await expect(page.locator('#attendance-heading')).toHaveText(c.title)
  await expect(page.locator('.activity-list > li')).toHaveCount(1)

  // Direct 1-click row Approve (no need to expand Details): 503 -> 409 CONFLICT -> 200 keeping same idempotency key
  const approveButton = page.getByRole('button', { name: new RegExp(`^${c.approveAction}:`) }).first()
  await approveButton.click()
  await expect(page.locator('#att-err-live-att-1')).toContainText(en.mgrUnavailable)
  // Second attempt triggers stale CONFLICT recovery, third succeeds preserving same idempotency key
  await approveButton.click()
  await expect(page.locator('#att-err-live-att-1')).toContainText(c.staleConflictError)
  await approveButton.click()
  await expect(page.locator('.activity-list > li').first()).toContainText(c.decisionSaved)
  await expect(page.locator('.activity-list > li').first()).toContainText(c.VERIFIED)
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).toBe(keys[0])
  // Verify live ATT-02 POST /volunteer-attendance retry keeping same idempotency key and ATT-04 PUT update
  actor.role_grants.push({ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } })
  await page.goto('http://127.0.0.1:5174/attendance/new')
  await page.locator('#att-date').fill('2026-12-07')
  await page.locator('#att-notes').fill('Live follow-up outreach.')
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.locator('#attendance-submit-error')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.submittedHeading, exact: true })).toBeVisible()
  expect(postKeys[0]).toBeTruthy()
  expect(postKeys[1]).toBe(postKeys[0])

  await page.getByRole('link', { name: c.openRecord, exact: true }).click()
  await expect(page.locator('#attendance-heading')).toHaveText(c.detailHeading)
  await page.getByRole('link', { name: c.editRecordAction, exact: true }).click()
  await page.locator('#att-edit-notes').fill('Live follow-up outreach updated.')
  await page.getByRole('button', { name: c.saveEditButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.updatedHeading, exact: true })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
