import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { attendanceOpsCopy } from '../src/features/attendance/opsCopy'
import { evaluationsCopy } from '../src/features/evaluations/copy'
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
    if (width === 360 || width === 1440) {
      await page.screenshot({ path: `docs/screenshots/${name}-${width}.png`, fullPage: true, animations: 'disabled' })
    }
  }
}

for (const locale of ['en', 'am'] as const) {
  test(`EVAL-03, ATT-05, and ATT-06 stay accessible and responsive (${locale})`, async ({ page }) => {
    test.setTimeout(240000)
    const ec = evaluationsCopy[locale]
    const ac = attendanceOpsCopy[locale]
    await page.addInitScript(l => localStorage.setItem('fgae.locale', l), locale)

    await login(page, 'project.manager@example.test', locale)
    await page.goto('/performance-evaluations/synthetic-eval-1')
    await expect(page.locator('#eval-detail-heading')).toContainText(ec.detailTitle)
    await responsive(page, `eval-detail-${locale}`)

    await login(page, 'volunteer@example.test', locale)
    await page.goto('/attendance/today')
    await expect(page.locator('#attendance-today-heading')).toHaveText(ac.todayTitle)
    await responsive(page, `att-today-${locale}`)

    await login(page, 'hr@example.test', locale)
    await page.goto('/attendance/reports')
    await expect(page.locator('#attendance-reports-heading')).toHaveText(ac.reportsTitle)
    await responsive(page, `att-reports-${locale}`)
  })
}

test('EVAL-03, ATT-05, and ATT-06 support quick mark, CSV export, and manager confirmation', async ({ page }) => {
  test.setTimeout(180000)
  const ec = evaluationsCopy.en
  const ac = attendanceOpsCopy.en

  // Denied check
  await login(page, 'finance.officer@example.test')
  await page.goto('/attendance/today')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/attendance/reports')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)

  // Volunteer marks today's attendance
  await login(page, 'volunteer@example.test')
  await page.goto('/attendance/today')
  await page.getByRole('button', { name: ac.markButton, exact: true }).first().click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(ac.savedMark)

  // HR exports UTF-8 BOM attendance report CSV and styled Excel (.xlsx), plus uses DatePicker popover
  await login(page, 'hr@example.test')
  await page.goto('/attendance/reports')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: ac.exportCsv, exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^fgae-attendance-report-.*-en\.csv$/)

  const [xlsxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: ac.exportExcel, exact: true }).click(),
  ])
  expect(xlsxDownload.suggestedFilename()).toMatch(/^fgae-attendance-report-.*-en\.xlsx$/)
  const xStream = await xlsxDownload.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of xStream!) chunks.push(chunk as Buffer)
  const xlsxBuf = Buffer.concat(chunks)
  expect(xlsxBuf[0]).toBe(0x50) // 'P'
  expect(xlsxBuf[1]).toBe(0x4b) // 'K'
  expect(xlsxBuf[2]).toBe(0x03)
  expect(xlsxBuf[3]).toBe(0x04)

  // Open selective calendar popover on Start date, check Axe WCAG 2.2 AA, screenshot, pick day 1
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#att-rep-start').locator('..').getByRole('button', { name: 'Open calendar' }).click()
  const pickerDialog = page.getByRole('dialog', { name: 'Choose Gregorian date' })
  await expect(pickerDialog).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations,
  ).toEqual([])
  await page.screenshot({ path: 'docs/screenshots/att-reports-datepicker-en-1440.png', fullPage: true, animations: 'disabled' })
  await pickerDialog.getByRole('combobox', { name: 'Month' }).selectOption('10') // November
  await pickerDialog.getByRole('combobox', { name: 'Year' }).selectOption('2026')
  await pickerDialog.getByRole('button', { name: 'Nov 1, 2026' }).click()
  await expect(pickerDialog).toHaveCount(0)
  await expect(page.locator('#att-rep-start')).toHaveValue('2026-11-01')

  // Supervisor resubmits v2 -> PM confirms evaluation
  await login(page, 'field.supervisor@example.test')
  await page.goto('/task-assignments/synthetic-tassign-1/evaluations')
  await page.locator('#eval-feedback').fill('Complete revised outreach evaluation ready for PM confirmation.')
  await page.getByRole('button', { name: ec.submitRevisedButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(ec.savedEval)

  await login(page, 'project.manager@example.test')
  await page.goto('/performance-evaluations/synthetic-eval-1')
  await page.getByRole('button', { name: ec.saveConfirmButton, exact: true }).click()
  await expect(page.locator('.membership-banner[data-tone="ok"]')).toContainText(ec.savedReview)
  await expect(page.locator('.task-progress-head .facility-status')).toContainText(ec.CONFIRMED)
})

test('live eval detail and attendance ops adapters send fetch requests without synthetic storage', async ({ page }) => {
  const admin = {
    id: 'live-admin-1',
    display_name: 'Live Admin',
    email: 'live.admin@example.org',
    account_status: 'ACTIVE',
    must_change_password: false,
    role_grants: [{ role: 'SUPER_ADMIN', scope: { kind: 'global', id: '*' } }],
  }
  await page.route('**/auth/refresh', r => r.fulfill({ json: { success: true, data: { access_token: 'tok' } } }))
  await page.route('**/auth/me', r => r.fulfill({ json: { success: true, data: admin } }))
  await page.route('**/api/v1/volunteer-attendance/my/today', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    return r.fulfill({
      json: { success: true, data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', todayDate: '2026-12-22', canMark: true, assignments: [] } },
    })
  })
  await page.route('**/api/v1/volunteer-attendance*', r => {
    if (r.request().isNavigationRequest() || r.request().resourceType() !== 'fetch') return r.continue()
    if (r.request().url().includes('/my/today')) return r.continue()
    return r.fulfill({
      json: {
        success: true,
        data: {
          ownerId: admin.id,
          complete: true,
          generatedAt: '2026-12-22T09:00:00Z',
          timezone: 'Africa/Addis_Ababa',
          projectOptions: [],
          volunteerOptions: [],
          filters: { projectId: '', volunteerId: '', startDate: '', endDate: '' },
          totals: { total: 0, present: 0, absent: 0, late: 0, excused: 0, verified: 0, pending: 0, rejected: 0 },
          rows: [],
        },
      },
    })
  })

  await page.goto('http://127.0.0.1:5174/attendance/today')
  await expect(page.getByText(attendanceOpsCopy.en.noActiveAssignments)).toBeVisible({ timeout: 15000 })
  await page.goto('http://127.0.0.1:5174/attendance/reports')
  await expect(page.getByText(attendanceOpsCopy.en.emptyReports)).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fgae.synthetic')))).toEqual([])
})
