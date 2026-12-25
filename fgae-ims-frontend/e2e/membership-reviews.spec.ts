import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { membershipCopy } from '../src/features/membership/copy'
import { membershipReviewCopy } from '../src/features/finance/copy'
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
      expect(Math.max(horizGap, vertGap)).toBeGreaterThanOrEqual(10)
    }
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`MEMREVIEW-01 and MEMREVIEW-02 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(180000)
    const c = membershipReviewCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'volunteer.manager@example.test', locale)
    await page.goto('/membership-reviews')
    await expect(page.locator('#memreview-heading')).toHaveText(c.title)
    await expect(page.locator('.memreview-table tbody tr')).toHaveCount(2)
    await responsive(page, `memreview-queue-${locale}`)

    await page.goto('/membership-reviews/synthetic-membership-7')
    await expect(page.locator('#memreview-heading')).toHaveText(c.detailTitle)
    await expect(page.getByRole('heading', { name: c.alreadyDecidedTitle, exact: true })).toBeVisible()
    await responsive(page, `memreview-detail-${locale}`)
  })
}

test('MEMREVIEW workflow validates decisions, enforces role denial, approves pending request, and preserves Volunteer access', async ({ page }) => {
  test.setTimeout(180000)
  const mc = membershipCopy.en
  const rc = membershipReviewCopy.en

  // Non-reviewers denied
  for (const email of ['hr@example.test', 'member@example.test']) {
    await login(page, email)
    await page.goto('/membership-reviews')
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  }

  // Applicant resubmits returned synthetic-membership-7 -> PENDING
  await login(page, 'multi.role@example.test')
  await page.goto('/membership/applications/synthetic-membership-7/edit')
  await page.locator('#membership-edit-cat-demo-youth').check()
  await page.locator('#membership-edit-note').fill('Confirmed youth category and resubmitted for reviewer approval.')
  await page.locator('#membership-edit-ack').check()
  await page.getByRole('button', { name: mc.resubmitButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: mc.correctedHeading, exact: true })).toBeVisible()

  // Volunteer Manager reviews pending application
  await login(page, 'volunteer.manager@example.test')
  await page.goto('/membership-reviews')
  await expect(page.locator('#memreview-heading')).toHaveText(rc.title)
  await page.getByRole('link', { name: new RegExp(`^${rc.reviewAction}:`) }).first().click()
  await expect(page).toHaveURL(/\/membership-reviews\/synthetic-membership-7$/)
  await expect(page.getByRole('heading', { name: rc.decisionHeading, exact: true })).toBeVisible()

  // Verify non-overlapping action buttons & capture pending decision UI
  await page.setViewportSize({ width: 1440, height: 900 })
  await expectNoButtonOverlap(page, '.activity-detail-actions > a, .activity-detail-actions > button')
  await expectNoButtonOverlap(page, '.review-actions > a, .review-actions > button')
  await page.screenshot({ path: 'docs/screenshots/memreview-pending-en-1440.png', fullPage: true, animations: 'disabled' })

  // RETURN validation requires reason
  await page.locator('#memreview-action-RETURN').check()
  await page.getByRole('button', { name: rc.submitDecision, exact: true }).click()
  await expect(page.locator('#memreview-reason')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#memreview-reason')).toBeFocused()

  // APPROVE transitions to ACTIVE_MEMBER
  await page.locator('#memreview-action-APPROVE').check()
  await page.locator('#memreview-reason').fill('Verified details against branch demo roster.')
  await page.getByRole('button', { name: rc.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: rc.savedHeading, exact: true })).toBeVisible()

  // Applicant keeps Volunteer access and sees ACTIVE_MEMBER + APPROVED
  await login(page, 'multi.role@example.test')
  await page.goto('/membership')
  await expect(page.locator('.facility-status').first()).toContainText(mc.ACTIVE_MEMBER)
  await expect(page.locator('.membership-review-pill')).toHaveText(mc.reviewAPPROVED)
  await page.goto('/workspaces/volunteer')
  await expect(page.locator('.workspace-value')).toHaveCount(4)
})

test('live membership review adapter retries PATCH keeping idempotency key and handles 409 conflict without mock fallback', async ({ page }) => {
  const rc = membershipReviewCopy.en
  const reviewer = {
    id: 'live-vm-1',
    display_name: 'Live VM',
    email: 'live.vm@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'VOLUNTEER_MANAGER', scope: { kind: 'branch', id: 'live-branch-a' } }],
  }
  let record = {
    id: 'live-mem-7',
    ownerId: 'live-owner-7',
    ownerName: 'Live Applicant',
    ownerEmail: 'applicant@example.org',
    isVolunteer: true,
    status: 'APPLIED',
    review: 'PENDING',
    categoryId: 'cat-1',
    category: 'Community',
    duesMinor: 10000,
    expiresAt: null as string | null,
    renewalEligible: false,
    branchId: 'live-branch-a',
    branchName: 'Live Branch A',
    areaId: 'live-area-a',
    areaName: 'Live Area A',
    contactPhone: '+251911000333',
    statement: 'Pending live membership review item.',
    documents: [],
    latestReviewerNote: '',
    canApply: false,
    canCorrect: false,
    canRenew: false,
    canDecide: true,
    lastKind: 'APPLICATION',
    version: 1,
    updatedAt: '2026-12-20T08:00:00Z',
    history: [],
    payments: [],
  }
  let patchCalls = 0
  const keys: string[] = []
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: reviewer } }))
  await page.route('**/membership/reviews/live-mem-7', r => {
    if (r.request().isNavigationRequest()) return r.continue()
    if (r.request().method() === 'GET') {
      return r.fulfill({
        json: { success: true, data: { ownerId: reviewer.id, generatedAt: '2026-12-20T09:00:00Z', record } },
      })
    }
    patchCalls++
    keys.push(r.request().headers()['idempotency-key']!)
    if (patchCalls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
    if (patchCalls === 2) return r.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    const body = r.request().postDataJSON()
    record = {
      ...record,
      status: body.action === 'APPROVE' ? 'ACTIVE_MEMBER' : record.status,
      review: body.action === 'APPROVE' ? 'APPROVED' : body.action === 'RETURN' ? 'RETURNED' : 'REJECTED',
      canDecide: false,
      version: 2,
      updatedAt: '2026-12-20T10:00:00Z',
    }
    return r.fulfill({
      json: {
        success: true,
        data: {
          record,
          snapshot: {
            ownerId: reviewer.id,
            complete: true,
            generatedAt: '2026-12-20T10:00:00Z',
            branches: [{ id: 'live-branch-a', areaId: 'live-area-a', name: 'Live Branch A' }],
            records: [record],
          },
          replayed: false,
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/membership-reviews/live-mem-7')
  await page.locator('#memreview-reason').fill('Approved via live backend retry verification.')
  await page.getByRole('button', { name: rc.submitDecision, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button', { name: rc.submitDecision, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(rc.staleConflictNote)
  await expect(page.getByRole('button', { name: rc.reloadButton, exact: true })).toBeVisible()
  await page.getByRole('button', { name: rc.submitDecision, exact: true }).click()
  await expect(page.getByRole('heading', { name: rc.savedHeading, exact: true })).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).toBe(keys[0])
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fgae.synthetic')))).toBe(false)
})
