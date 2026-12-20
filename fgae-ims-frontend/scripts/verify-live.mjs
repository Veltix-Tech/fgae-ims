import { readdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const files = await readdir('dist/assets')
const scripts = files.filter(file => file.endsWith('.js'))
assert(scripts.length, 'Build the live bundle first')
const text = (await Promise.all(scripts.map(file => readFile(`dist/assets/${file}`, 'utf8')))).join('\n')
for (const marker of ['synthetic-attendance-', 'att-hist-', 'assign-hist-', 'synthetic-assignment-', 'synthetic-facility-', 'synthetic-branch-', 'synthetic-area-', 'fgae.synthetic.areas', 'synthetic-admin-', 'synthetic-membership-', 'membership-none-', 'demo-community', 'demo-youth', 'demo-associate', 'BUD-DEMO-', 'synthetic-suspended-user', 'synthetic-allowance-', 'synthetic-collection-', 'synthetic-budget-', 'synthetic-work-', 'synthetic-staff-', 'Demo-only-2026!', 'example.test', 'fgae.synthetic.auth', 'fgae.synthetic.recovery', 'fgae.synthetic.credentials', 'fgae.synthetic.registration', 'synthetic-registration-', 'synthetic-application-', 'fgae.synthetic.corrections', 'synthetic-returned-application', 'account-photo:', 'demo-reset-', 'synthetic-reset-', 'fictional-person', 'synthetic-allocation-', 'fictional-area']) {
  assert(!text.includes(marker), `Synthetic marker leaked into live build: ${marker}`)
}
for (const endpoint of ['/workspaces/hr/overview', '/workspaces/super-admin/overview', '/auth/login', '/auth/refresh', '/auth/me', '/auth/forgot-password', '/auth/reset-password/validate', '/auth/reset-password', '/auth/first-login/password', '/volunteers/applications', '/volunteers/applications/me', '/volunteers/applications/me/corrections', '/resubmit', '/account/me', '/password', '/photos', '/volunteers/registration/config', '/volunteers/registration/draft', '/volunteers/registration/documents', '/projects', '/activities', '/branch-progress', '/assignments', '/volunteer-attendance', '/personnel', '/membership/me', '/membership/applications', '/membership/renewals', '/membership/reviews', '/budgets']) assert(text.includes(endpoint), `Missing live endpoint ${endpoint}`)
console.log('PASS: live bundle contains auth endpoints and excludes synthetic accounts, credentials and storage.')
