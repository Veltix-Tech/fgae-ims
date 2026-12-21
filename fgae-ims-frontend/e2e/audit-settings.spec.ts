import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { auditCopy } from '../src/features/audit/copy'
import { settingsCopy } from '../src/features/settings/copy'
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
  test(`AUDIT-01 and SETTINGS-01 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const ac = auditCopy[locale]
    const sc = settingsCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'super.admin@example.test', locale)

    await page.goto('/audit')
    await expect(page.locator('#audit-heading')).toHaveText(ac.title)
    const linkStyle = await page.locator('.audit-table .activity-title-link').first().evaluate(el => {
      const s = getComputedStyle(el)
      return { color: s.color, decoration: s.textDecorationLine }
    })
    expect(linkStyle.color).not.toBe('rgb(0, 0, 238)')
    expect(linkStyle.decoration).toBe('none')
    await responsive(page, `audit-${locale}`)

    await page.goto('/settings')
    await expect(page.locator('#settings-heading')).toHaveText(sc.title)
    await responsive(page, `settings-${locale}`)
  })
}

test('AUDIT-01 and SETTINGS-01 deny non-admin roles, persist audited policy updates, and export UTF-8 BOM CSV', async ({ page }) => {
  test.setTimeout(180000)
  const ac = auditCopy.en
  const sc = settingsCopy.en

  for (const email of ['hr@example.test', 'finance.officer@example.test', 'volunteer@example.test']) {
    await login(page, email)
    await page.goto('/audit')
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
    await page.goto('/settings')
    await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  }

  await login(page, 'super.admin@example.test')
  await page.goto('/settings')
  await page.getByRole('button', { name: sc.saveButton, exact: true }).click()
  await expect(page.locator('#settings-reason')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#settings-reason')).toBeFocused()

  await page.locator('#settings-conflict-BLOCK').check()
  await page.locator('#settings-annual-fee').fill('200.00')
  await page.locator('#settings-reason').fill('Updated overlap policy and provisional sample dues.')
  await page.getByRole('button', { name: sc.saveButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: sc.savedHeading, exact: true })).toBeVisible()

  await page.getByRole('link', { name: sc.openAudit, exact: true }).first().click()
  await expect(page.locator('#audit-heading')).toHaveText(ac.title)
  await expect(page.getByText('Updated overlap policy and provisional sample dues.')).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: ac.exportCsv, exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^fgae-audit-.*-en\.csv$/)
  const stream = await download.createReadStream()
  let content = ''
  for await (const chunk of stream!) content += chunk.toString('utf8')
  expect(content.startsWith('\uFEFF')).toBe(true)
  expect(content).toContain('Africa/Addis_Ababa')
  expect(content).toContain('Updated overlap policy')
})

test('live audit and settings adapters enforce Idempotency-Key without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  const settings = {
    vmReviewMode: 'PEER_REQUIRED',
    membershipRenewalEnabled: false,
    membershipNote: '',
    feesEnabled: true,
    annualFeeMinor: 15000,
    youthFeeMinor: 5000,
    feeRequiredBeforeApproval: false,
    assignmentConflictPolicy: 'WARN_ALLOW',
    version: 1,
    updatedAt: '2026-12-20T09:00:00Z',
  }
  const keys: string[] = []
  let calls = 0
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/audit*', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-20T09:00:00Z',
          timezone: 'Africa/Addis_Ababa',
          filters: { q: '', module: '', from: '', to: '' },
          entries: [{
            id: 'live-aud-1',
            module: 'SETTINGS',
            recordId: 'policy-settings',
            recordTitle: 'Live policy settings',
            action: 'SETTINGS_UPDATE',
            actorName: admin.display_name,
            at: '2026-12-20T09:00:00Z',
            reason: 'Initial baseline.',
            href: '/settings',
          }],
        },
      },
    })
  })
  await page.route('**/settings', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    if (r.request().method() === 'PUT') {
      calls++
      keys.push(r.request().headers()['idempotency-key']!)
      if (calls === 1) return r.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      return r.fulfill({ json: { success: true, data: { settings: { ...settings, version: 2 }, history: [], replayed: false } } })
    }
    return r.fulfill({
      json: { success: true, data: { ownerId: admin.id, generatedAt: '2026-12-20T09:00:00Z', provisional: true, settings, history: [] } },
    })
  })

  await page.goto('http://127.0.0.1:5174/audit')
  await expect(page.getByText('Initial baseline.')).toBeVisible({ timeout: 15000 })

  await page.goto('http://127.0.0.1:5174/settings')
  await page.locator('#settings-reason').fill('Live verified settings update.')
  await page.getByRole('button', { name: settingsCopy.en.saveButton, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)

  await page.getByRole('button', { name: settingsCopy.en.saveButton, exact: true }).click()
  await expect(page.getByRole('heading', { name: settingsCopy.en.savedHeading, exact: true })).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[0]).toBe(keys[1])
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
