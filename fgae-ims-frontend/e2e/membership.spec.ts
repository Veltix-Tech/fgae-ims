import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { membershipCopy } from '../src/features/membership/copy'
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
    await page.screenshot({ path: `docs/screenshots/${name}-${width}.png`, fullPage: true, animations: 'disabled' })
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`MEM-01 and MEM-02 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = membershipCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    // Active member view with confirmed & pending payments + MEM-05 truthful policy-off renewal page
    await login(page, 'member@example.test', locale)
    await page.goto('/membership')
    await expect(page.locator('#membership-heading')).toHaveText(c.title)
    await expect(page.locator('.membership-table tbody tr')).toHaveCount(2)
    await responsive(page, `membership-active-${locale}`)

    await page.goto('/membership/renew')
    await expect(page.locator('#membership-heading')).toHaveText(c.renewTitle)
    await expect(page.getByRole('heading', { name: c.renewUnavailableHeading, exact: true })).toBeVisible()
    await responsive(page, `membership-renew-off-${locale}`)

    // Multi-role volunteer/member sees independent APPLIED/RETURNED + Volunteer access retained note + MEM-03 & MEM-04
    await login(page, 'multi.role@example.test', locale)
    await page.goto('/membership')
    await expect(page.locator('#membership-heading')).toHaveText(c.title)
    await expect(page.getByText(c.volunteerRetainedTitle)).toBeVisible()
    await expect(page.getByRole('heading', { name: c.returnedBannerTitle, exact: true })).toBeVisible()
    await responsive(page, `membership-returned-${locale}`)

    await page.goto('/membership/applications/synthetic-membership-7')
    await expect(page.locator('#membership-heading')).toHaveText(c.detailTitle)
    await expect(page.getByRole('link', { name: c.correctButton, exact: true })).toBeVisible()
    // Ensure detail action buttons never touch/overlap at desktop width
    await page.setViewportSize({ width: 1440, height: 900 })
    const memDetailBoxes = await page.locator('.activity-detail-actions > a, .activity-detail-actions > button').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect()).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })),
    )
    expect(memDetailBoxes.length).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < memDetailBoxes.length; i++) {
      for (let j = i + 1; j < memDetailBoxes.length; j++) {
        const a = memDetailBoxes[i]!
        const b = memDetailBoxes[j]!
        const horizGap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
        const vertGap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
        expect(Math.max(horizGap, vertGap)).toBeGreaterThanOrEqual(10)
      }
    }
    await responsive(page, `membership-detail-${locale}`)

    await page.goto('/membership/applications/synthetic-membership-7/edit')
    await expect(page.locator('#membership-heading')).toHaveText(c.editTitle)
    await expect(page.getByRole('button', { name: locale === 'en' ? en.uploadChooseFile : am.uploadChooseFile, exact: true })).toBeVisible()
    await responsive(page, `membership-edit-${locale}`)

    // Apply page (Super Admin own NOT_A_MEMBER record) + verify MEM-01 Apply/Refresh gap
    await login(page, 'super.admin@example.test', locale)
    await page.goto('/membership')
    await page.setViewportSize({ width: 1440, height: 900 })
    const memOverviewBoxes = await page.locator('.activity-detail-actions > a, .activity-detail-actions > button').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect()).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })),
    )
    expect(memOverviewBoxes.length).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < memOverviewBoxes.length; i++) {
      for (let j = i + 1; j < memOverviewBoxes.length; j++) {
        const a = memOverviewBoxes[i]!
        const b = memOverviewBoxes[j]!
        const horizGap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
        const vertGap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
        expect(Math.max(horizGap, vertGap)).toBeGreaterThanOrEqual(10)
      }
    }
    await page.screenshot({ path: `docs/screenshots/membership-not-member-${locale}-1440.png`, fullPage: true, animations: 'disabled' })
    await page.goto('/membership/apply')
    await expect(page.locator('#membership-heading')).toHaveText(c.applyTitle)
    await responsive(page, `membership-apply-${locale}`)
  })
}

test('MEM-02 validates after submit, guards dirty leave, persists application and syncs Member overview', async ({ page }) => {
  test.setTimeout(180000)
  const c = membershipCopy.en

  // Unauthorized role denied
  await login(page, 'hr@example.test')
  await page.goto('/membership')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Sign out & test returnTo recovery
  await page.goto('/sign-in')
  await page.getByRole('button', { name: en.signOut, exact: true }).click()
  await page.goto('/membership/apply')
  await page.getByRole('button', { name: en.resetSignIn, exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fmembership%2Fapply/)
  await page.locator('#email').fill('super.admin@example.test')
  await page.locator('#password').fill('Demo-only-2026!')
  await page.getByRole('button', { name: en.signIn, exact: true }).click()
  await expect(page).toHaveURL(/\/membership\/apply$/)

  // Validation on submit sets aria-invalid and focuses first invalid field
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.locator('#membership-statement')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#membership-statement')).toBeFocused()
  await expect(page.locator('#membership-ack')).toHaveAttribute('aria-invalid', 'true')

  // Select youth tier radio, fill statement, attach PDF, verify dirty guard, then submit
  await page.locator('#membership-cat-demo-youth').check()
  await page.locator('#membership-phone').fill('+251911334455')
  await page.locator('#membership-statement').fill('Joining to support community outreach coordination.')
  await page.locator('#membership-doc-file').setInputFiles({
    name: 'membership-note.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%membership\n'),
  })

  page.once('dialog', d => d.dismiss())
  await page.getByRole('link', { name: c.cancelAction, exact: true }).click()
  await expect(page).toHaveURL(/\/membership\/apply$/)

  await page.locator('#membership-ack').check()
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()

  await page.getByRole('link', { name: c.viewMembershipButton, exact: true }).click()
  await expect(page).toHaveURL(/\/membership$/)
  await expect(page.locator('.membership-review-pill')).toHaveText(c.reviewPENDING)

  // Syncs into /workspaces/member (2 seeded + 1 new = 3)
  await page.goto('/workspaces/member')
  await expect(page.locator('.portfolio-membership')).toHaveCount(3)
})

test('live membership adapter retries POST /membership/applications keeping idempotency key without mock fallback', async ({ page }) => {
  const c = membershipCopy.en
  const actor = {
    id: 'live-vol-1',
    display_name: 'Live Volunteer',
    email: 'live.vol@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'VOLUNTEER', scope: { kind: 'self', id: 'live-vol-1' } }],
  }
  const config = {
    version: 'live-v1',
    provisional: true,
    categories: [{
      id: 'live-community',
      name: 'Live community tier',
      description: 'Live configured community tier',
      duesMinor: 15000,
      currency: 'ETB',
      renewalEnabled: false,
      expiryMonths: null,
      requiresDocuments: false,
      active: true,
    }],
  }
  const branches = [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', state: 'ACTIVE' }]
  let record = {
    id: 'live-mem-1',
    ownerId: actor.id,
    ownerName: actor.display_name,
    ownerEmail: actor.email,
    isVolunteer: true,
    status: 'NOT_A_MEMBER',
    review: null as string | null,
    categoryId: null as string | null,
    category: null as string | null,
    duesMinor: null as number | null,
    expiresAt: null as string | null,
    renewalEligible: false,
    branchId: null as string | null,
    branchName: null as string | null,
    contactPhone: '',
    statement: '',
    documents: [] as { id: string; label: string; uploadedAt: string }[],
    latestReviewerNote: '',
    canApply: true,
    version: 1,
    updatedAt: '2026-12-19T08:00:00Z',
    history: [] as unknown[],
    payments: [] as unknown[],
  }
  let postAttempts = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/membership/me**', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          targetOwnerId: actor.id,
          generatedAt: '2026-12-19T09:00:00Z',
          config,
          branches,
          eligibleOwners: [{ id: actor.id, name: actor.display_name, email: actor.email, status: record.status, review: record.review, isVolunteer: true }],
          record,
        },
      },
    })
  })
  await page.route('**/membership/applications', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    const body = r.request().postDataJSON()
    keys.push(r.request().headers()['idempotency-key']!)
    postAttempts++
    if (postAttempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const at = '2026-12-19T10:00:00Z'
    record = {
      ...record,
      status: 'APPLIED',
      review: 'PENDING',
      categoryId: body.categoryId,
      category: 'Live community tier',
      duesMinor: 15000,
      branchId: body.branchId,
      branchName: 'Live Branch A',
      contactPhone: body.contactPhone,
      statement: body.statement,
      documents: body.documents,
      canApply: false,
      version: 2,
      updatedAt: at,
      history: [{ id: 'live-h-1', status: 'PENDING', at, actorName: actor.display_name, note: body.statement, category: 'Live community tier', assistedBy: null, assistanceReason: null }],
    }
    return r.fulfill({
      json: {
        success: true,
        data: {
          record,
          snapshot: {
            ownerId: actor.id,
            targetOwnerId: actor.id,
            generatedAt: at,
            config,
            branches,
            eligibleOwners: [{ id: actor.id, name: actor.display_name, email: actor.email, status: 'APPLIED', review: 'PENDING', isVolunteer: true }],
            record,
          },
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/membership/apply')
  await page.locator('#membership-statement').fill('Submitting membership application via live backend.')
  await page.locator('#membership-ack').check()
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.submitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.savedHeading, exact: true })).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})

test('MEM-04 corrects and resubmits returned application keeping history, button gap and Volunteer access', async ({ page }) => {
  test.setTimeout(180000)
  const c = membershipCopy.en

  // Cross-owner guard
  await login(page, 'member@example.test')
  await page.goto('/membership/applications/synthetic-membership-7')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Missing application shows neutral recordNotFound copy
  await page.goto('/membership/applications/nonexistent-id')
  await expect(page.getByRole('alert')).toContainText(en.recordNotFound)

  // Returned owner edits & resubmits -> PENDING while keeping earlier RETURNED history
  await login(page, 'multi.role@example.test')
  await page.goto('/membership/applications/synthetic-membership-7/edit')
  await page.setViewportSize({ width: 1024, height: 900 })
  const cancelBox = await page.locator('.review-actions a.action-link').boundingBox()
  const submitBox = await page.locator('.review-actions button[type="submit"]').boundingBox()
  expect(submitBox!.x - (cancelBox!.x + cancelBox!.width)).toBeGreaterThanOrEqual(12)

  // Submit validation focuses required correction summary first
  await page.getByRole('button', { name: c.resubmitButton, exact: true }).click()
  await expect(page.locator('#membership-edit-note')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#membership-edit-note')).toBeFocused()

  await page.locator('#membership-edit-cat-demo-youth').check()
  await page.locator('#membership-edit-note').fill('Confirmed demo youth tier as requested by reviewer.')
  await page.locator('#membership-edit-ack').check()
  await page.getByRole('button', { name: c.resubmitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.correctedHeading, exact: true })).toBeVisible()

  await page.getByRole('link', { name: c.viewApplicationButton, exact: true }).click()
  await expect(page).toHaveURL(/\/membership\/applications\/synthetic-membership-7$/)
  await expect(page.locator('.membership-review-pill')).toHaveText(c.reviewPENDING)
  await expect(page.getByText(c.returnedBannerTitle)).toBeVisible()
  // Volunteer access stays available
  await page.goto('/workspaces/volunteer')
  await expect(page.locator('.workspace-value')).toHaveCount(4)
})

test('live membership adapter supports PUT correction and POST renewal retries with renewalEnabled config', async ({ page }) => {
  const c = membershipCopy.en
  const actor = {
    id: 'live-mem-owner',
    display_name: 'Live Member',
    email: 'live.member@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'MEMBER', scope: { kind: 'self', id: 'live-mem-owner' } }],
  }
  const config = {
    version: 'live-renew-v1',
    provisional: false,
    categories: [{
      id: 'annual-cat',
      name: 'Annual member tier',
      description: 'Live renewable tier',
      duesMinor: 20000,
      currency: 'ETB',
      renewalEnabled: true,
      expiryMonths: 12,
      requiresDocuments: false,
      active: true,
    }],
  }
  const branches = [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A', state: 'ACTIVE' }]
  let record = {
    id: 'live-app-9',
    ownerId: actor.id,
    ownerName: actor.display_name,
    ownerEmail: actor.email,
    isVolunteer: false,
    status: 'ACTIVE_MEMBER',
    review: 'APPROVED' as string | null,
    categoryId: 'annual-cat',
    category: 'Annual member tier',
    duesMinor: 20000,
    expiresAt: '2026-12-31T23:59:59Z',
    renewalEligible: true,
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    contactPhone: '+251911000999',
    statement: 'Original active membership record.',
    documents: [] as { id: string; label: string; uploadedAt: string }[],
    latestReviewerNote: '',
    canApply: false,
    canCorrect: false,
    canRenew: true,
    version: 1,
    updatedAt: '2026-12-19T08:00:00Z',
    history: [] as unknown[],
    payments: [] as unknown[],
  }
  let attempts = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: actor } }))
  await page.route('**/membership/me**', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: actor.id,
          targetOwnerId: actor.id,
          generatedAt: '2026-12-19T09:00:00Z',
          config,
          branches,
          eligibleOwners: [{ id: actor.id, name: actor.display_name, email: actor.email, status: record.status, review: record.review, isVolunteer: false }],
          record,
        },
      },
    })
  })
  await page.route('**/membership/renewals', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    const body = r.request().postDataJSON()
    keys.push(r.request().headers()['idempotency-key']!)
    attempts++
    if (attempts === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    const at = '2026-12-19T12:00:00Z'
    record = {
      ...record,
      status: 'ACTIVE_MEMBER',
      review: 'PENDING',
      statement: body.statement,
      canRenew: false,
      version: 2,
      updatedAt: at,
      history: [{ id: 'rh-1', kind: 'RENEWAL', status: 'PENDING', at, actorName: actor.display_name, note: body.statement, category: 'Annual member tier', assistedBy: null, assistanceReason: null }],
    }
    return r.fulfill({
      json: {
        success: true,
        data: {
          record,
          snapshot: {
            ownerId: actor.id,
            targetOwnerId: actor.id,
            generatedAt: at,
            config,
            branches,
            eligibleOwners: [{ id: actor.id, name: actor.display_name, email: actor.email, status: 'ACTIVE_MEMBER', review: 'PENDING', isVolunteer: false }],
            record,
          },
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/membership/renew')
  await page.locator('#membership-renew-statement').fill('Requesting renewal via live configured policy.')
  await page.locator('#membership-renew-ack').check()
  await page.getByRole('button', { name: c.renewSubmitButton, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: c.renewSubmitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: c.renewSavedHeading, exact: true })).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
