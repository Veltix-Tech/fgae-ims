import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { en } from '../src/i18n/locales/en/auth'
import { am } from '../src/i18n/locales/am/auth'
const liveRegistrationConfig = {
  version: 'live-registration-test-1',
  requiredFields: ['fullName', 'email', 'phone', 'birthDate', 'gender', 'branchId'],
  branches: [
    { id: 'fictional-branch-a', name: 'Demo branch A' },
    { id: 'fictional-branch-b', name: 'Demo branch B' },
  ],
  documents: [{ id: 'identity', label: { en: 'Identity document', am: 'የማንነት ማረጋገጫ' }, required: true, types: ['application/pdf', 'image/jpeg', 'image/png'], maxBytes: 5 * 1024 * 1024 }],
}
const password = 'My fictional application phrase'
const email = 'applicant@example.test'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=', 'base64')
const proof = { name: 'identity.png', mimeType: 'image/png', buffer: png }
async function details(page: Page) {
  await page.locator('#reg-fullName').fill('ሐና አበበ')
  await page.locator('#reg-email').fill(email)
  await page.locator('#reg-phone').fill('0912 345 678')
  await page.locator('#reg-birthDate').fill('2000-02-29')
  await page.locator('#reg-gender').click(); await page.locator('#reg-gender-options').locator(`[data-option-value=${'FEMALE'}]`).click()
  await page.locator('#reg-branchId').click(); await page.locator('#reg-branchId-options').locator(`[data-option-value=${'fictional-branch-a'}]`).click()
}
async function account(page: Page) {
  await page.locator('#reg-password').fill(password)
  await page.locator('#reg-confirmation').fill(password)
}
async function documentsStep(page: Page, copy = en) {
  await details(page); await page.getByRole('button', { name: copy.regNext, exact: true }).click()
  await account(page); await page.getByRole('button', { name: copy.regNext, exact: true }).click()
}
for (const locale of ['en', 'am'] as const) {
  const copy = locale === 'en' ? en : am
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`registration ${locale} ${width}px accessible four steps, pending submission and sign-in`, async ({ page }) => {
      test.setTimeout(120000)
      await page.addInitScript(locale => localStorage.setItem('fgae.locale', locale), locale)
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/register')
      await expect(page.locator('#reg-fullName')).toBeVisible()
      await expect(page).toHaveTitle(copy.regTitle)
      for (let step = 0; step < 4; step++) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: `docs/screenshots/register-${locale}-${width}-step${step + 1}.png`, fullPage: true, animations: 'disabled' })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
        if (step === 0) {
          await page.getByRole('button', { name: copy.regNext, exact: true }).click()
          await expect(page.locator('#reg-fullName')).toBeFocused()
          await details(page)
        } else if (step === 1) {
          await account(page)
          await page.locator('#reg-confirmation').fill('mismatch')
          await page.getByRole('button', { name: copy.regNext, exact: true }).click()
          await expect(page.locator('#reg-confirmation')).toBeFocused()
          await page.locator('#reg-confirmation').fill(password)
        } else if (step === 2) {
          await page.getByRole('button', { name: copy.regNext, exact: true }).click()
          await expect(page.getByRole('alert')).toContainText(copy.regMissingDocument)
          await page.locator('#file-identity').setInputFiles(proof)
          await expect(page.getByRole('link', { name: copy.regPreview })).toBeVisible()
          await expect(page.locator('.uploaded-file img')).toBeVisible()
        } else {
          await expect(page.locator('.registration-summary')).toContainText('ሐና አበበ')
          await expect(page.locator('.review-files')).toContainText(proof.name)
          await expect(page.locator('input[type="password"]')).toHaveCount(0)
          await page.getByRole('button', { name: copy.regSubmit }).click()
          await expect(page.locator('#reg-confirmed')).toBeFocused()
          await page.locator('#reg-confirmed').check()
        }
        await page.getByRole('button', { name: step === 3 ? copy.regSubmit : copy.regNext, exact: true }).click()
      }
      await expect(page.getByRole('heading', { name: copy.regSuccessHeading })).toBeFocused()
      await page.screenshot({ path: `docs/screenshots/register-${locale}-${width}-success.png`, fullPage: true, animations: 'disabled' })
      if (locale === 'am') expect(await page.locator('body').innerText()).not.toContain('።')
      await page.reload()
      await expect(page.getByRole('heading', { name: copy.regSuccessHeading })).toBeVisible()
      await page.getByRole('link', { name: copy.resetSignIn }).click()
      await page.locator('#email').fill(email)
      await page.locator('#password').fill(password)
      await page.getByRole('button', { name: copy.signIn, exact: true }).click()
      await expect(page.getByRole('heading', { name: copy.signedIn })).toBeVisible()
      await expect(page.getByText(copy.application, { exact: true })).toBeVisible()
      await expect(page.locator('.role-list')).toHaveCount(0)
      await page.getByRole('link', { name: copy.appLink }).click()
      await expect(page.getByRole('heading', { name: copy.appPending, exact: true })).toBeVisible()
      await expect(page.locator('.application-details')).toContainText('ሐና አበበ')
      await expect(page.locator('.application-files')).toContainText(proof.name)
      await page.reload()
      await expect(page.locator('.application-details')).toContainText(email)
    })
  }
}
test('registration saved draft keeps file blobs, excludes passwords and preserves language/unsaved decisions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/register'); await documentsStep(page)
  await page.locator('#file-identity').setInputFiles(proof)
  await expect(page.getByRole('link', { name: en.regPreview })).toBeVisible()
  await page.getByRole('button', { name: en.regSaveDraft, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(en.regSaved)
  page.once('dialog', dialog => dialog.accept()); await page.reload()
  await expect(page.getByRole('status')).toContainText(en.regRestored)
  await expect(page.getByRole('link', { name: en.regPreview })).toBeVisible()
  await page.getByRole('button', { name: en.regBack, exact: true }).click()
  await expect(page.locator('#reg-password')).toHaveValue('')
  await account(page)
  await page.locator('#language').click()
  await page.locator('#language-options').getByRole('button', { name: 'አማርኛ', exact: true }).click()
  await expect(page.locator('#reg-password')).toHaveValue(password)
  await expect(page.locator('.registration-step')).toHaveCSS('animation-name', 'none')
  await page.getByRole('link', { name: am.recoveryBack }).click()
  await expect(page.getByRole('heading', { name: am.regLeaveHeading })).toBeFocused()
  await page.getByRole('button', { name: am.resetKeepEditing }).click()
  await expect(page.locator('#reg-password')).toHaveValue(password)
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('fgae.synthetic.registration.v1'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    return new Promise<string>(resolve => { const request = db.transaction('items').objectStore('items').get('draft'); request.onsuccess = () => { resolve(JSON.stringify(request.result)); db.close() } })
  })
  expect(stored).not.toContain(password)
  await page.getByRole('link', { name: am.recoveryBack }).click()
  await page.getByRole('button', { name: am.regLeaveConfirm }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
})
test('registration draft conflict preserves edits, reload resolves and delete clears saved progress', async ({ page, context }) => {
  await page.goto('/register'); await details(page)
  await page.getByRole('button', { name: en.regSaveDraft, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(en.regSaved)
  const other = await context.newPage(); await other.goto('/register')
  await other.locator('#reg-fullName').fill('Another saved name')
  await other.getByRole('button', { name: en.regSaveDraft, exact: true }).click()
  await expect(other.getByRole('status')).toContainText(en.regSaved)
  await page.bringToFront()
  await page.locator('#reg-fullName').fill('My unsaved name')
  await page.getByRole('button', { name: en.regSaveDraft, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(en.regConflict)
  await expect(page.locator('#reg-fullName')).toHaveValue('My unsaved name')
  await page.getByRole('button', { name: en.regReload, exact: true }).click()
  await page.locator('.leave-confirmation').getByRole('button', { name: en.regReload, exact: true }).click()
  await expect(page.locator('#reg-fullName')).toHaveValue('Another saved name')
  await page.getByRole('button', { name: en.regDiscardDraft }).click()
  await page.getByRole('button', { name: en.regDeleteConfirm }).click()
  await expect(page.locator('#reg-fullName')).toHaveValue('')
  await page.reload(); await expect(page.locator('#reg-fullName')).toHaveValue('')
})
test('registration bad upload, offline retry, replacement/removal and duplicate email', async ({ page, context }) => {
  await page.goto('/register'); await documentsStep(page)
  await page.locator('#file-identity').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<html>') })
  await expect(page.getByRole('alert')).toContainText(en.regFileType)
  await context.setOffline(true)
  await page.locator('#file-identity').setInputFiles(proof)
  await expect(page.getByRole('alert')).toContainText(en.regUploadFailed)
  await context.setOffline(false)
  await page.getByRole('button', { name: en.resetRetry, exact: true }).click()
  await expect(page.getByRole('link', { name: en.regPreview })).toBeVisible()
  await page.locator('#file-identity').setInputFiles({ ...proof, name: 'replacement.png' })
  await expect(page.locator('.uploaded-file')).toContainText('replacement.png')
  await page.getByRole('button', { name: en.regRemove }).click()
  await expect(page.locator('.uploaded-file')).toHaveCount(0)
  await page.locator('#file-identity').setInputFiles(proof)
  await expect(page.getByRole('link', { name: en.regPreview })).toBeVisible()
  await page.getByRole('button', { name: en.regNext, exact: true }).click()
  await page.locator('.review-heading').filter({ hasText: en.regDetails }).getByRole('button', { name: en.regEdit }).click()
  await page.locator('#reg-email').fill('volunteer@example.test')
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: en.regNext, exact: true }).click()
  await page.locator('#reg-confirmed').check()
  await page.getByRole('button', { name: en.regSubmit }).click()
  await expect(page.locator('#reg-email')).toHaveValue('volunteer@example.test')
  await expect(page.locator('#reg-email-error')).toContainText(en.regEmailUsed)
})
test('live registration config retry, empty branches, upload cancel/retry and idempotent submit', async ({ page }) => {
  test.setTimeout(90000)
  await page.route('**/volunteers/registration/config', route => route.fulfill({ status: 503, json: {} }))
  await page.route('**/volunteers/registration/draft', route => route.fulfill({ json: { success: true, data: null } }))
  await page.goto('http://127.0.0.1:5174/register')
  await expect(page.getByRole('alert')).toContainText(en.regUnavailable)
  await page.route('**/volunteers/registration/config', route => route.fulfill({ json: { success: true, data: { ...liveRegistrationConfig, branches: [] } } }))
  await page.getByRole('button', { name: en.resetRetry, exact: true }).click()
  await expect(page.getByText(en.regEmptyBranches)).toBeVisible()
  await page.route('**/volunteers/registration/config', route => route.fulfill({ json: { success: true, data: liveRegistrationConfig } }))
  await page.getByRole('button', { name: en.resetRetry, exact: true }).click()
  await documentsStep(page)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const doc = { id: 'test-document', typeId: 'identity', name: proof.name, mime: proof.mimeType, size: png.length }
  await page.route('**/volunteers/registration/documents', async route => { await gate; await route.fulfill({ json: { success: true, data: doc } }).catch(() => {}) })
  await page.locator('#file-identity').setInputFiles(proof)
  await expect(page.getByRole('button', { name: en.regNext, exact: true })).toBeDisabled()
  await page.getByRole('button', { name: en.regCancelUpload }).click()
  await expect(page.getByRole('alert')).toContainText(en.regUploadCancelled)
  release()
  await page.route('**/volunteers/registration/documents', route => route.fulfill({ json: { success: true, data: doc } }))
  await page.route('**/volunteers/registration/documents/test-document/content', route => route.fulfill({ contentType: 'image/png', body: png }))
  await page.getByRole('button', { name: en.resetRetry, exact: true }).click()
  await expect(page.getByRole('link', { name: en.regPreview })).toBeVisible()
  await page.getByRole('button', { name: en.regNext, exact: true }).click()
  await page.locator('#reg-confirmed').check()
  const keys: string[] = []
  await page.route('**/volunteers/applications', async route => { keys.push(route.request().headers()['idempotency-key']!); await route.fulfill({ status: 503, json: {} }) })
  await page.getByRole('button', { name: en.regSubmit }).click()
  await expect(page.getByRole('alert')).toContainText(en.regUnavailable)
  await page.route('**/volunteers/applications', async route => {
    keys.push(route.request().headers()['idempotency-key']!)
    await route.fulfill({ json: { success: true, data: { id: 'APP-TEST', email, submittedAt: new Date().toISOString(), status: 'PENDING' } } })
  })
  await page.getByRole('button', { name: en.regSubmit }).click()
  await expect(page.getByRole('heading', { name: en.regSuccessHeading })).toBeVisible()
  expect(keys).toHaveLength(2); expect(keys[0]).toBe(keys[1])
  expect(await page.evaluate(() => localStorage.getItem('fgae.synthetic.credentials.v1'))).toBeNull()
})
