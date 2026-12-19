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

    // Active member view with confirmed & pending payments
    await login(page, 'member@example.test', locale)
    await page.goto('/membership')
    await expect(page.locator('#membership-heading')).toHaveText(c.title)
    await expect(page.locator('.membership-table tbody tr')).toHaveCount(2)
    await responsive(page, `membership-active-${locale}`)

    // Multi-role volunteer/member sees independent APPLIED/RETURNED + Volunteer access retained note
    await login(page, 'multi.role@example.test', locale)
    await page.goto('/membership')
    await expect(page.locator('#membership-heading')).toHaveText(c.title)
    await expect(page.getByText(c.volunteerRetainedTitle)).toBeVisible()
    await expect(page.getByRole('heading', { name: c.returnedBannerTitle, exact: true })).toBeVisible()
    await responsive(page, `membership-returned-${locale}`)

    // Apply page (Super Admin own NOT_A_MEMBER record)
    await login(page, 'super.admin@example.test', locale)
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
