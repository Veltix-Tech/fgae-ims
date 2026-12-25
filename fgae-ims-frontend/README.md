# FGAE IMS frontend

React, strict TypeScript and Vite frontend for the Family Guidance Association of Ethiopia.

## Current review scope
**AUTH-01..05**, **APP-01..02**, **ACCOUNT-01**, **HOME-01..10**, **USER-01**, **USER-01-BULK**, **USER-02..04**, **AREA-01..04**, **BRANCH-01..04**, **FACILITY-01..04**, **REVIEW-01..02**, **VOL-00..03**, **PROJECT-01..04**, **ACT-01..04**, **ALLOC-01..02**, **ASSIGN-01..04**, **ATT-01..04**, **PERSON-01..04**, **MEM-01..05**, **MEMREVIEW-01..02**, **BUDGET-01..04**, **ALLOW-01..04**, **PAYOUT-01..02**, **PAY-01..04**, **REPORT-01**, **NOTICE-01**, **AUDIT-01**, and **SETTINGS-01** (`88/88` planned inventory units — `100%`) are approved on `origin/eyob`; `0/88` remain `PLANNED`. English and Amharic translations cover navigation, validation, status badges, service errors, impact guards, and review summaries. Self-hosted Noto Sans and Noto Serif Ethiopic fonts use the SIL Open Font License. Phosphor is the icon family. `public/brand/mark.svg` is a replaceable placeholder, not the organization's official logo.

Implemented protected routes resolve to Sign in with validated `returnTo` recovery when the session is missing or expired, without exposing protected records or synthetic data in live mode. No deployment has been performed.

## Commands
Requires Node.js 22.12+ (verified with 22.20.0) and npm. From this frontend directory:

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
npm run verify:live
```

`npm run dev` serves synthetic Sign in at http://127.0.0.1:5173/sign-in. `npm run dev:live` selects the live service. Copy `.env.example` to `.env.local` to set the public API origin. `npm run build` builds live assets; `npm run build:mock` explicitly builds a synthetic review version. `npm run preview` serves the most recent build. Build modes select one adapter through a Vite alias; a data-mode environment variable cannot silently override them. Live mode never falls back to synthetic data.

Browser tests use installed Microsoft Edge (Chromium), start mock/live servers on ports 5173/5174 and check both languages at 360, 390, 768, 1024 and 1440 px. Reports are written to ignored `playwright-report/`, traces to `test-results/`, screenshots to local ignored `docs/screenshots/`.
Set `PLAYWRIGHT_CHANNEL=chromium` to use Playwright's installed Chromium, or `PLAYWRIGHT_EXECUTABLE_PATH` to use a specific local Chromium executable. On a busy machine, append `--workers=1 --timeout=180000` to the browser test command and set `PLAYWRIGHT_EXPECT_TIMEOUT=15000` when page readiness exceeds the default five-second assertion budget.

## Synthetic review accounts
Development only; do not enter real credentials in the synthetic review app. Every account below initially uses `Demo-only-2026!`; a completed synthetic reset replaces it for that account:

| Role/state | Email |
|---|---|
| Super Admin | super.admin@example.test |
| HR | hr@example.test |
| Area Manager | area.manager@example.test |
| Branch Manager | branch.manager@example.test |
| Volunteer Manager | volunteer.manager@example.test |
| Field Supervisor | field.supervisor@example.test |
| Finance Officer | finance.officer@example.test |
| Volunteer | volunteer@example.test |
| Project Manager | project.manager@example.test |
| Member | member@example.test |
| Pending applicant | pending@example.test |
| Returned applicant | returned@example.test |
| Temporary credential | first.login@example.test |
| Volunteer and Member | multi.role@example.test |
| Inactive | inactive@example.test |

Synthetic sessions use versioned sessionStorage, expire after 15 minutes, survive refresh and are cleared by Sign out. Plaintext passwords are never stored; synthetic reset credentials use local salted verifiers. Invalid schema resets the synthetic session. Clearing site session storage resets this page's synthetic state. Offline behavior uses the browser's real connection status; loading and HTTP failures are tested through service doubles/network interception outside the workplace interface. No development switch is rendered in the application. Live bundles exclude fixtures and demo credentials.

## Architecture and integration
`src/features/auth` owns the current page; `src/app` the public layout; `src/components` shared primitives; `src/i18n` typed dictionaries; `src/services/contracts` stable models; `src/services/http` transport; `src/services/adapters` live DTO mapping; `src/mocks` synthetic service; `src/permissions` role/scope pairs. Components consume services rather than fixtures. Empty feature directories are plans only.

Role grants retain individual scopes. SYSTEM_ADMIN maps to Super Admin at the API boundary. Unknown roles have no grants. Pending applicants and first-login identities cannot acquire operational access. These checks are frontend behavior; backend authorization remains required.

Documented endpoint paths implemented by the live adapter: POST /auth/login, POST /auth/refresh, GET /auth/me. The DTOs remain proposed. POST /auth/logout is also proposed. Access tokens stay in memory; cookie credentials are included, refreshes are serialized and identity requests retry once after renewal. No running authentication backend has been verified; the repository backend currently exposes only a health scaffold. Cookie/CORS policy, DTO agreement, logout invalidation and real authentication require backend work.

Local `docs/` holds requirements, the ordered 87-page implementation plan, progress and integration handover, and remains ignored. Page approval, cross-page integration, backend readiness and fluent Amharic terminology review are separate milestones. Account settings is approved and pushed. The Super Admin overview is approved. The HR overview is the current review page; remaining role dashboards remain planned.

## Shared motion
`src/components/Button.tsx` provides immediate pointer/touch and centered keyboard ripple feedback. Use it for buttons on every future page. `src/styles/motion.css` provides reusable entrance/stagger/state transitions using centralized duration/easing tokens; current Sign in also includes hover/press/focus feedback. Nonessential motion and ripples are disabled with prefers-reduced-motion. Effects never delay service actions. The shared motion revision is approved and applies to each page as it is implemented.

## Password recovery review
Open http://127.0.0.1:5173/forgot-password or use Forgot your password? on Sign in. Submit any syntactically valid fictional email; every address receives the same generic result. In synthetic mode the request is recorded, **no email is sent**, and a synthetic delivery token is created for eligible fictional accounts. Confirmation survives refresh for 15 minutes. Resend is available after 60 seconds; changing the address retains the cooldown. Use browser offline mode to test recovery after failure. The service journal and confirmation use versioned sessionStorage and contain no reset tokens or passwords. Reload clears an unsubmitted email draft; language switching and recoverable failures preserve it.

The proposed live POST /auth/forgot-password contract requires backend implementation, non-enumerating response/timing, rate limits, idempotency, token delivery and email-provider integration. Live mode never falls back to synthetic recovery. Read local docs/INTEGRATION_HANDOVER.md for C-AUTH-05. Reset completion (/reset-password) is approved.


## Reset password review
Try http://127.0.0.1:5173/reset-password#token=demo-reset-volunteer for the fictional `volunteer@example.test` account. Use a different password of 12-128 characters, then sign in with it. That password persists locally across refresh; `Demo-only-2026!` stops working for the reset account. The link is single-use. Expired/used examples: `#token=demo-reset-expired` and `#token=demo-reset-used`. Opening `/reset-password` without a token shows instructions to reopen the email link. Tokens are consumed from the URL into memory; refreshing the form also requires reopening the original link.

For a new synthetic recovery request, developer tools can inspect `fgae.synthetic.credentials.v1` in localStorage and use its latest `links` token in `/reset-password#token=...`. No email is delivered and no developer controls appear in workplace UI. These are fictional development tokens only. To reset this synthetic credential state deliberately, remove that localStorage item and the corresponding synthetic session; this restores default demo credentials and review token fixtures. Do not use this against real user data.

Live validation and completion are proposed POST /auth/reset-password/validate and POST /auth/reset-password. Backend agreement, secure token handling, password policy enforcement and session revocation are required. Local docs/INTEGRATION_HANDOVER.md defines C-AUTH-06/07. Twelve-character minimum, fifteen-minute synthetic reset expiry and P03 handling after reset are proposed policies. Fluent Amharic terminology review remains pending. First-login password change is approved.

## First-login password change review
Open http://localhost:5173/sign-in and use `first.login@example.test` / `Demo-only-2026!`. Select **Set your password**, enter that temporary password, choose a different 12-128 character password and confirm it. After saving, sign in again with the new password. The temporary password no longer works and this account no longer requires setup. Keep the same hostname (`localhost` or `127.0.0.1`) throughout: browser storage is origin-specific.

The form at `/first-login` requires an authenticated temporary-credential session. Anonymous/expired sessions and accounts without a required change cannot use it. Wrong credentials, policy/network failures and language switches preserve entries in memory; refresh clears password drafts. Signing out with entries asks before discarding them. No new roles, scopes or account approval are granted by changing a password. Synthetic credentials persist through the existing local credential store; to repeat setup use a fresh fictional `first.{role-address}@example.test` account, e.g. `first.hr@example.test`, or deliberately reset the demo store as described above. Never enter real credentials in this preview.

The proposed authenticated POST `/auth/first-login/password` uses the shared bearer/cookie client, idempotency and one renewal retry. The backend must enforce P03 and perform atomic password replacement/session revocation; real integration has not been verified. Local docs/INTEGRATION_HANDOVER.md records C-AUTH-08, including replay after an uncertain completion. The page requires a new sign-in after success. Volunteer self-registration is approved.

## Volunteer self-registration review
Open http://localhost:5173/register or use **Register as a volunteer** on the signed-out Sign in form. Complete four steps: details, account, documents and review. Use fictional personal data, a new fictional email and a password of 12-128 characters. The demo requests one PDF/JPEG/PNG identity document up to 5 MiB; use a harmless test file. Required fields/documents and the two demo branches are proposed service configuration, not confirmed organizational policy.

Save draft explicitly to keep your details, current step and uploaded files in this browser. Passwords are excluded; re-enter them after reopening. Unsaved navigation asks before discarding changes. Concurrent draft edits show a conflict with a deliberate reload option. File upload supports progress, cancel, retry, preview, replacement and removal. Saved drafts and file blobs use the dedicated `fgae.synthetic.registration.v1` IndexedDB database. Removing a file from the form detaches its reference; separately uploaded blobs remain in the synthetic database until deliberately cleared. This allows pending application documents to remain available for the next page. Do not store real identity documents in this demo.

Submit creates a pending synthetic account/application and retains a confirmation receipt across refresh in the same tab. Sign in with the email and password you chose; the account remains pending with no operational role grants. Duplicate emails are rejected, identical retries are deduplicated and registration never approves an application. No email delivery is implemented. Registration does not automatically switch an existing signed-in account; sign out before testing a new applicant. Keep the same hostname throughout.

Live application submission uses the documented POST `/volunteers/applications`; configuration, draft and document endpoints/DTOs are proposed and need backend agreement. Real upload scanning/storage/ownership, secure password handling, cookie/CSRF protections, anti-abuse, account creation and review workflows require backend implementation. See local docs/INTEGRATION_HANDOVER.md for C-AUTH-09 through C-AUTH-12. Applicants can now sign in and choose **View my application** to see their own submission.


## My application review
Open http://localhost:5173/sign-in, use your fictional registration email/password, and choose **View my application**. Alternatively use `pending@example.test` / `Demo-only-2026!` for a small pending fixture or `volunteer@example.test` for an approved fixture (unless you changed its password in the reset preview). The page at `/my-application` requires a current session and allows only applicants or volunteers with their own self scope. Other roles use their future review/workspace pages, not this applicant route.

The page shows current status, submitted details in expandable sections, attached document names/types/sizes, and newest-first decision history. Refresh checks the service again; foreground focus and a 60-second foreground timer also verify the session and current data. Failed checks hide sensitive content and provide retry. Cross-tab authentication changes invalidate the displayed snapshot. Sign out removes the view. English/Amharic formatting uses Gregorian dates and Addis Ababa time; changing language does not modify the record. Shared motion/ripple respects reduced-motion preferences.

New synthetic registrations remain pending and show their actual submitted details/document references. Seeded pending/volunteer history is explicitly fictional; missing optional details are shown as not provided. No reviewer action, role grant, approval or account activation occurs on this read-only page. Returned/rejected states and feedback are exercised through intercepted live responses in browser tests; no development status switch appears in the product. Returned pending applicants can now choose Make requested changes to open the correction form. Document downloads/previews are not offered on this page; the metadata list is not a broken link.

Proposed C-APP-01: authenticated GET `/volunteers/applications/me` returns `{success:true,data:{application:null|OwnApplication}}`. The backend must derive the owner from the authenticated session, enforce access even if frontend checks are bypassed, filter history to applicant-visible feedback, and return authoritative status without granting access based on the displayed decision. Live requests use the shared bearer/cookie client, one renewal retry and no-store. Unknown/malformed statuses, another owner's record and inconsistent histories fail closed. No actual application backend has been verified. Read local `docs/INTEGRATION_HANDOVER.md` for the complete proposed contract.


## Correct returned application review
Use http://localhost:5173/sign-in with `returned@example.test` / `Demo-only-2026!`, choose **View my application**, then **Make requested changes**. Sign out first if another account is already signed in. This dedicated fictional account starts with a returned application requesting phone/branch confirmation and an identity document. Existing signup accounts stay pending; no reviewer screen or decision shortcut is added.

At `/my-application/edit`, read the reviewer feedback, edit the requested fields and upload a harmless PDF/JPEG/PNG up to 5 MiB. Only requested fields/document types are editable; email/account access is unchanged. Upload supports preview, replace/remove, cancellation and retry. Save draft explicitly to restore corrections and attachments later. Deleting a correction draft restores last submitted values without withdrawing the application. Leaving with unsaved work asks before discarding it. Draft conflicts retain your entries and require an explicit reload of the latest saved version.

Review shows old/new values and document changes. Confirm accuracy and resubmit: the application returns to pending, the correction draft is cleared, and earlier decisions and previous submitted values are retained. No approval, role assignment or operational access occurs. Refresh the status page to see the updated values and full history. Reloading the completed edit URL shows that no corrections are open; the durable status/history is the source of truth, not a cached success message.

Synthetic correction records/drafts/history/receipts use `fgae.synthetic.corrections.v1` in localStorage, keyed by owner. Corrected document blobs use owner/application-bound keys in the existing synthetic IndexedDB. Clearing that specific localStorage key deliberately restores the returned demo fixture for another test; it does not reset passwords. Detached blobs remain until the synthetic database is deliberately cleared. Keep one hostname throughout and never enter real identity documents. The proposed correction policy and fixture branch/document requirements need organizational confirmation.

Live C-APP-02 through C-APP-05 use authenticated `/volunteers/applications/me/corrections` endpoints for context, drafts, documents and resubmission. Session ownership, allowed changes, version conflicts, attachment scanning/storage, durable idempotency and atomic status/history/draft updates require backend implementation. The frontend uses the shared bearer/cookie client, one renewal retry, safe error mapping, cancellation and no demo fallback. Real backend integration and fluent Amharic terminology approval remain pending. Account settings is now available from the signed-in confirmation.


## Registration layout revision
The registration welcome panel now follows its content height instead of stretching with the entire form. Reduced top/header spacing brings the first field roughly 90 pixels higher on desktop while retaining comfortable spacing and natural scrolling. The change is scoped to registration; mobile panels remain full width. Desktop English and mobile Amharic registration/submit/status checks pass.

## Account settings review
Sign in at http://localhost:5173/sign-in using a fictional active-role or pending applicant account, then choose **Account settings**. The `/account` page offers permitted display-name/contact edits, read-only sign-in email, profile JPEG/PNG upload/change/removal (2 MiB proposal), account language preference and a password section. Temporary-credential accounts must complete first-login setup first. Unknown-role active identities cannot use this page.

Profile/photo/language edits take effect through **Save changes**. **Discard changes** confirms before restoring the saved profile/photo/preference and clearing password entries. Unsaved navigation/sign-out is guarded; recoverable failures retain entries. Photo replacement preserves the previous selection until upload succeeds. Uploaded photos remain unattached until a profile save, and detached blobs require retention cleanup. Concurrent version changes preserve local edits and offer explicit reload. The language selector in the header changes the interface without overwriting form values; the account language field saves a per-account preference and previews that selection. Browser interface selection persists separately and is not forcibly overridden on save.

Open **Change password**, enter the current password, then a different 12-128 character password and matching confirmation. Save/discard profile changes first. Success invalidates prior sessions and requires sign-in with the new password. Wrong current password, mismatch, network and server errors retain password entries only in memory; reload clears them. Identical uncertain retries reuse their idempotency key. No password, confirmation or token is included in saved profile data. Pending accounts retain their state and empty grants.

The synthetic credential store now holds owner-keyed profiles with optimistic versions and password-change idempotency digests. Profile names appear on subsequent session restore/sign-in; saved signup/application submissions are historical records and are not rewritten by account-profile edits. Profile photo blobs use owner-tagged account-photo keys in the existing synthetic IndexedDB. Do not use real personal data or photos in the demo. Both the 2 MiB photo limit and personal-field ownership policy are proposed until confirmed by FGAE.

Live `/account/me`, `/account/me/photos`, authorized photo-content and `/account/me/password` DTOs/endpoints are proposed C-ACCOUNT-01..03. Backend ownership, permitted-field enforcement, name/contact synchronization with HR records, image decoding/scanning/storage/retention, verified login-email changes, secure hashing and atomic session revocation/idempotency require backend implementation. No live backend integration is claimed. Full J09 frontend behavior is tested; human Amharic review remains pending. Next review unit after approval: **Super Admin overview**.


## Super Admin overview review
Open http://localhost:5173/sign-in, use `super.admin@example.test` / `Demo-only-2026!` (or its changed password), then select **Open organization overview**. `/workspaces/super-admin` shows organization-wide application totals, pending/returned follow-up and the six latest application updates. Account settings, refresh and sign-out work; no links to unbuilt review, finance or organization pages are shown. No decisions or account activation happen on this page.

Counts derive from the same saved synthetic registration/correction records as applicant status, deduplicated by person. Multi-role accounts do not double-count applications. New submissions and correction resubmissions appear after refresh. Pending/returned/approved/rejected application statuses remain separate from account activation. Empty responses show zeros and an empty state; service errors hide records instead of reporting false zeros. Refresh, foreground focus and a visible-page 60-second timer revalidate access. Cross-tab auth changes clear records. Dates use Gregorian/Africa/Addis_Ababa formatting.

Live mode proposes GET /workspaces/super-admin/overview, authenticated with cookie/bearer, no-store and one renewal retry. It requires an active global Super Admin, validates response owner/scope/counts/recent metadata, and never falls back to synthetic data. Real backend aggregation and authorization remain pending. Current overview scope covers application records only; future module summaries are added as their services are implemented.


## HR overview review
Sign in at http://localhost:5173/sign-in as `hr@example.test` / `Demo-only-2026!` (or its changed password), then choose **Open HR overview**. `/workspaces/hr` shows personnel totals, employment states, covered branches, contact/job follow-up counts and up to six recently updated personnel records. The default HR account sees three fictional records in Demo branch A; Super Admin sees all five across both branches. No personnel edit, approval, access-granting or unbuilt-page links appear.

Personnel fixtures are explicitly separate from authentication role grants and volunteer applications. Branch/area HR grants are evaluated individually; unrelated role scopes never widen HR visibility. Snapshot validation rejects another requester, out-of-scope branches/records, invalid counts/statuses and incomplete recent results. Backend must independently enforce these permissions. Account access and employment status are shown separately. Contact and job follow-up categories can overlap.

Synthetic permitted account names/contact fields project into linked personnel summaries; filling HR's own missing phone through Account settings clears that contact flag after refresh, without changing employment/location/job data. Personnel timestamps describe personnel-record updates, not account edits. Real personnel records, HR field ownership rules, configurable required fields and account-status synchronization need backend agreement. Live endpoint GET /workspaces/hr/overview is proposed; live mode never falls back to fixtures.

## Manager overview review batch

Use `area.manager@example.test`, `branch.manager@example.test` or `volunteer.manager@example.test` with `Demo-only-2026!` in mock mode. Each overview filters records by the matching role and organizational scope before calculating totals. Application summaries are exclusive to Volunteer Manager and unrestricted Super Admin access. Related mock allocations, assignments and attendance drive coordination totals; existing application submissions and corrections update the application summary. Shared animations, ripple buttons, reduced motion, English/Amharic, responsive layouts and session/error handling apply to all three pages.

These pages provide read-only overviews. Allocation editing, volunteer assignment, application decisions and membership management remain separate planned workflows. Membership summaries await their domain service. Live mode requires the proposed authenticated `GET /workspaces/{manager-kind}/overview` endpoints; no backend integration has been claimed.

## Field, finance and volunteer review batch

HOME-06/07/08 are implemented for review at `/workspaces/field-supervisor`, `/workspaces/finance-officer` and `/workspaces/volunteer`. Mock accounts are `field.supervisor@example.test`, `finance.officer@example.test` and `volunteer@example.test`, initially using `Demo-only-2026!` unless changed in an earlier local password flow.

Supervisors see only assignments and evidence records belonging to their supervision grants. Volunteers see only their own work, attendance, allowances and collections, with a working link to My application. Finance summaries use matching organizational grants and independent approval/disbursement capabilities; P06 excludes self-created requests from approval and self-approved requests from disbursement. Global Super Admin has unrestricted overview access. Attendance and verification states remain distinct. Totals include all scoped snapshot records; recent lists show up to six. Confirmed collections and paid allowances are separate ETB totals, using integer minor units. Pending, failed and processing transactions never count as successful funds.

The existing shared operations records feed assignment/attendance summaries. Fictional finance fixtures are isolated from live builds. These are read-only overviews: attendance submission/decisions, allowance verification/approval, payout initiation and membership remain separate planned workflows. Proposed live GET `/workspaces/{kind}/overview` contracts require complete scoped snapshots and server authorization; backend integration is pending. Both languages, responsive layouts, shared ripple/animations, reduced motion, focus handling, refresh, sign-out and error states are included.

## Project, membership and user directory review batch

HOME-09, HOME-10 and USER-01 are ready for review at `/workspaces/project-manager`, `/workspaces/member` and `/users`. Sign in with `project.manager@example.test`, `member@example.test` or `super.admin@example.test`, using `Demo-only-2026!` unless changed locally. All ten role overviews are now implemented; this latest batch awaits user review.

Project Manager shows assigned projects, linked activities, distinct volunteers, submitted versus verified evidence, available budgets and recent allowance states. Member shows own membership status, review history, configured dues, expiry/renewal availability and payment updates. Successful payments never imply membership approval. Missing configuration remains explicitly unavailable. The mock membership category and dues are fictional examples, not organizational policy.

Users and Access is restricted to global Super Admin. It supports combined name/email/scope search, status and role filters, eight-row pagination, paired roles/scopes, temporary-password indicators, empty results and refresh. Registered accounts and saved profile changes appear in the mock directory. Account creation, access details and grant/status editing (USER-02/03/04) remain the next planned batch; earlier local plan approval labels did not correspond to implemented code and have been corrected.

English/Amharic, responsive layouts, shared animations/ripple, reduced motion, accessibility, session clearing and retry states apply throughout. Live mode proposes authenticated GET `/workspaces/project-manager/overview`, `/workspaces/member/overview` and `/users/overview`; complete snapshots and server-side authorization are required. Backend integration and fluent Amharic review remain pending. The previous HOME-06/07/08 batch was approved and pushed as `7550b74`.

## Navigation and accordion revision

Signed-in users now get a responsive workspace chooser instead of a stacked login confirmation. The obsolete workspace-unavailable message is removed. Authenticated pages use a persistent permission-filtered navigation sidebar with Administration, Workspaces and Account accordion groups; the menu collapses on smaller screens. Active destinations are highlighted. Existing account/application unsaved-change guards remain active for sidebar navigation.

Operational layouts now use 90% of available width (up to 1800px) with a dedicated sidebar column on desktop. Super Admin can open Users and Access directly from Administration to find search, combined filters and pagination. The existing native dropdowns in registration, application corrections, account language settings and directory filters now share an expandable selector with ripple feedback, keyboard operation, Escape/outside dismissal, selected-state feedback and reduced-motion support. This shared component is the default for future selectors and expandable navigation.

Navigation polish: desktop sidebar increased to 300px and the shell to 94% width, moving navigation nearer the left edge. Account settings and application pages retain the sidebar. Directory paging focuses its heading with preventScroll and preserves the results area's height across pages, preventing jumps on short final pages. Shared AnimatedResults supplies 160ms opacity/translation feedback for committed search/filter/paging updates, cancels superseded animations, respects reduced motion and never delays data updates. Future lists can pass a changeKey and a filter resetKey to reuse it.

Latest layout adjustment: sidebar restored to 240px within the 90%-width shell. Paginated results now use their natural content height, including short final pages; no maximum-page height is retained. AnimatedResults accepts changeKey for reusable result feedback, while pagination retains preventScroll focus.

Latest reviewed behavior: smooth native scrolling and rounded, themed scrollbars apply globally, with reduced-motion and forced-color support. The header retains its original behavior. HOME-09, HOME-10 and USER-01 plus the shared navigation/accordion revisions were approved for GitHub push on 2026-11-20.

## Mobile navigation and scrolling

A fixed Navigation button stays within reach on mobile/tablet layouts. It opens a native modal bottom sheet with the same authorized accordion groups and active-page indication as the desktop sidebar. Escape, Close and the backdrop dismiss it; focus returns to the trigger and the page retains its position. Background scrolling is locked while the sheet is open. Resizing to desktop closes the sheet and restores the sidebar. Touch safe areas, reduced motion, keyboard focus containment and English/Amharic are supported.

Global native smooth scrolling and slim rounded scrollbars apply throughout, with stable page gutters, contained scrolling in menus and reduced-motion/high-contrast fallbacks. The header remains in its original position and does not hide or reveal on scroll. Result containers fit their current content rather than retaining a previous page's height.

## Account administration review batch

USER-02/03/04 implement Create Account (`/users/new`), Account Access Details (`/users/{id}`) and Edit Access (`/users/{id}/edit`). Sign in as `super.admin@example.test` with `Demo-only-2026!` unless changed locally. Open Users and Access, choose Create account, or open a person's name for details/editing.

Create and edit use paired role/scope rows, status selection, reasons and a confirmation review. Details show before/after audit history. Temporary passwords appear only in the completion handover, with reveal/copy, and are removed on leaving or after five minutes. A lost handover requires an authorized replacement; credentials never appear in profile/audit history or persistent plaintext storage. Created accounts must change the temporary password at first login. Pending accounts cannot carry roles. Scope and membership/application states remain separate. Last-ready-admin protection, stale-edit conflicts and session revocation are enforced in mock services; real enforcement depends on the proposed backend endpoints.

All three pages use shared desktop/mobile navigation, accordion selectors, result animations, reduced motion and English/Amharic. Backend integration and fluent Amharic review are pending. Names/contact details remain managed by Account settings; the access editor keeps name/email read-only. Existing fixture records begin at version 1 with no fabricated audit history. The backend contract is documented locally in docs/INTEGRATION_HANDOVER.md (ignored by Git).


## Area management review batch

AREA-01/02/03 implement the Areas list (`/areas`), Create Area (`/areas/new`) and Area Details (`/areas/{id}`). Open **Areas** in Administration. Super Admin can create an area with a unique code/name, optional description and required reason, review the values, confirm and inspect its creation history. Search, status filters and eight-row pagination apply to the same permitted records, with URL persistence and shared result animations.

Area, Branch and Volunteer Managers have scoped read-only access. Branch Managers see their permitted branch and its parent area, not sibling branches. Creation does not move branches or grant roles. New active areas are available in account role/scope selectors. Area editing and archiving are the following planned page; this batch preserves relationships and explains the impact requirement without implementing those actions early.

English/Amharic, five responsive widths, accessible accordion selectors, desktop/mobile navigation, ripple/reduced-motion behavior, dirty-form protection, session clearing, duplicate detection and idempotent retry handling are included. Live GET/POST `/areas` contracts are proposed; backend implementation and fluent Amharic review remain pending. The user-approved USER-02/03/04 batch was pushed as `817c1b7`.


## Directory layout consistency

Management directories reuse `DirectoryToolbar`: one primary Create action beside the directory heading, directly above filters and records, stacked below the heading on mobile. Areas uses a single directory surface with aligned name/code, status and scoped branch-count rows, explicit column labels on desktop and stacked records on mobile. Create Account uses the same toolbar in the account directory. Preserve the documented UI plan and shared patterns when adding future pages.


## Area maintenance and branch review batch

AREA-04, BRANCH-01 and BRANCH-02 add Edit Area (`/areas/{id}/edit`), Branches (`/branches`) and Create Branch (`/branches/new`). Open an area's details and choose **Edit area**, or open **Branches** under Administration. The Branches directory reuses the approved toolbar and row layout, with search, status/parent-area accordion filters and eight-row pagination. Only Super Admin can edit/create; managers see permitted branches and parent areas.

Area changes require a reason and before/after confirmation. The edit page shows archive dependencies, protects against stale versions, preserves history and supports archive/restore for eligible areas. Active linked branches, unfinished work or active accounts with direct area grants block archiving; the service checks again at save. Creating a branch requires an active parent area and preserves all existing relationships. New active branches become available in account scopes and volunteer registration choices. Mutations include duplicate detection and idempotent retries.

Both languages, five screen widths, shared navigation/animations, reduced motion, accessibility, dirty-form guards and session clearing apply. Backend contracts and archive policy remain proposed; real integration and fluent Amharic review are pending. Branch detail/edit remain the next batch. The approved area and directory-layout changes were pushed as `82a9cdb`.


## Branch maintenance and facilities review batch

BRANCH-03, BRANCH-04 and FACILITY-01 add Branch Details (`/branches/{id}`), Edit Branch (`/branches/{id}/edit`) and Facilities (`/facilities`). Open a branch name in Branches or an area's details. Branch Details shows its parent, linked facilities and expandable change history. Super Admin can edit the branch, review before/after values and confirm a required reason. Scope-limited managers have read-only access.

Archiving checks active facilities, unfinished work, assigned accounts, current personnel, open applications, active volunteers and unsettled finance. Moving a branch to another active area requires no operational or historical references; changing status and parent together is blocked. IDs and audit history remain intact. Stale edits and duplicate codes/names are rejected, and retries retain the original operation key. Branch names propagate to current HR, account, registration and operational lookups.

Facilities uses the approved directory layout with search, status/area/branch accordion filters, persistent URL filters and eight-row pagination. Both languages, shared desktop/mobile navigation, animations, ripple and reduced motion apply. Facility creation/detail/edit belong to the next three-page batch. Live contracts are implemented in frontend adapters; backend endpoints and fluent Amharic review remain pending.


## Facility maintenance review batch

FACILITY-02/03/04 implement Create Facility (`/facilities/new`), Facility Details (`/facilities/{id}`) and Edit Facility (`/facilities/{id}/edit`). Open **Facilities** under Administration. The Create action stays beside the directory heading, and each facility name opens details. Branch details also link directly to their facilities. Only a ready Super Admin can create or edit; managers see permitted records read-only.

Create/edit collects name, code, location, parent branch and a required reason, followed by confirmation. Details show parent links and expandable before/after history. Unique codes and names within a branch, active parent selection, stale-version conflicts, retained retry keys and session clearing are enforced. Archive preserves records but is blocked by active assignments or pending attendance. Moving branches requires no operational or historical links and an unchanged status. Archived records can be restored only under an active branch and area. The mock organization transaction serializes facility changes with branch/area maintenance.

Existing fictional assignments now reference facilities and show their current facility names. Future operational writes must extend the dependency checks as those domains are implemented. Both languages, five screen widths, accessibility, accordion controls, shared navigation and animations are included. Backend endpoints and final dependency policy remain proposed; fluent Amharic review remains pending. Prior approved changes, including login/session presentation, were pushed as `5bdcec9`.


## Return after sign-in
Expired-session sign-in actions preserve the requested protected route, query filters and fragment in a validated `returnTo` parameter. Successful login or session restoration returns directly to that page. Required password replacement retains the destination through its completion and subsequent sign-in. Only implemented same-origin protected routes are accepted; external URLs, unsupported routes and authentication loops are ignored. Destination services still enforce role/scope permissions. Intentional account navigation and plain sign-in retain their existing behavior. This preserves the destination, not unsaved form values.


## Facilities directory presentation
Facilities keeps Create beside the directory heading and uses one compact search bar, an animated Filters disclosure and an icon refresh action. Status, area and branch selectors are collapsed initially; active filters remain visible as removable chips, with a clear-all action when filtering. Records use aligned facility/code, branch/area, location and status columns with direct detail links, subtle hover states and compact status badges. Mobile stacks the same records without horizontal scrolling. Existing scoped filtering, URL persistence and content-sized pagination remain intact.


## Application review and staff registration

The next review batch adds `/applications`, `/applications/{id}` and `/volunteers/register`. Open Application review in the shared navigation. The directory includes search, accordion filters, URL-persisted pagination and direct detail links. Details show identity, documents, registration source, fee-policy configuration status and decision history. Authorized reviewers can approve with branch/optional supervisor placement, request specific field/document corrections, or reject with a reason. Revision checks reject stale decisions and retained idempotency keys make retries safe.

Super Admin registration creates an active volunteer. Volunteer Manager registration remains pending and requires another authorized reviewer. Staff accounts receive a unique temporary credential in the completion handover only; pending accounts gain no operational permissions. Reveal/copy/clear controls, five-minute clearing and mandatory first-login replacement are included. A lost credential requires an authorized reset. Approval atomically records the application, volunteer profile, reviewed account details and volunteer grant. Public applicants retain their existing password. Corrections/resubmissions preserve prior versions and feed back into the same review queue.

The mock adapter persists these linked workflows locally for testing. The live adapter uses authenticated proposed `/volunteers/review` endpoints with strict response validation, refresh handling, upload progress and no synthetic fallback. The backend must implement authorization, storage transactions, document ownership, provisioning and audit. Fee policy is explicitly unconfigured; this batch does not invent a fee or mark payment as completed. Optional supervisor choices require an explicit compatible branch/area/global assignment; supervision-only grants do not imply a branch.

English/Amharic, five responsive widths, keyboard/accessibility checks, session return, dirty-form protection, shared accordions, ripple and animated directory results are covered. Approved Facilities/return-flow changes were pushed as `973b7fe`; this new three-page batch is prepared locally for review.


## Volunteer directory and profile maintenance

The next three-page batch adds `/volunteers`, `/volunteers/{id}` and `/volunteers/{id}/edit`. The shared Volunteers navigation group includes the directory, application review and staff registration according to the signed-in user's permissions. The directory keeps registration beside its heading, with search, accordion status/membership/branch filters, URL-persisted pagination and animated results. Records come from approved applications and linked volunteer profiles; pending applicants do not appear as active volunteers.

Super Admin and scoped Volunteer Managers can maintain identity fields, branch, optional supervisor and ACTIVE/INACTIVE volunteer status. Area and Branch Managers have scoped read-only access with contact/identity fields, application links and private audit details removed at the service boundary. Profiles show membership independently, permitted assignment/attendance context and actor/time/reason history with before/after values. Login email remains read-only. Approved applications retain their original evidence when the operational profile changes.

Edits require a reason and confirmation, protect unsaved changes, retain retry keys and reject stale versions. Active assignments and pending attendance block deactivation and placement changes. Transfers require permission on both branches; transfers/reactivation require active organizational parents. Status and placement changes are separate decisions. Volunteer status does not disable account sign-in or alter membership. Explicit name/phone edits synchronize those account fields atomically; status-only changes leave account settings unchanged. Existing manager summaries and branch dependency checks use the maintained volunteer placement/status and retain historical references.

Mock workflows are ready for review; proposed live endpoints are authenticated GET `/volunteers`, GET `/volunteers/{id}` and PUT `/volunteers/{id}`. Backend authorization, redaction, transactions, audit, assignment eligibility and dependency checks remain integration requirements. English/Amharic responsive and accessibility checks cover all three pages. The full regression run also exposed and fixed a mock recovery cooldown timestamp boundary issue. The previous application-review batch is approved and pushed as `eddff93`; this volunteer batch is approved, including consistent Edit profile button padding and full-width mobile sizing.


## Project directory, creation and details

The current review batch adds `/projects`, `/projects/new` and `/projects/{id}`. The directory retains the shared Create action placement, search, accordion status filter, URL-preserved pagination, natural content height and animated results. Project detail groups objectives/dates, activities, assigned volunteers, attendance/evidence, budget availability, allowance requests and creation audit into responsive accordion sections. Project names in the existing Project Manager overview now open details, and desktop/mobile navigation includes Projects.

Ready Super Admins can create projects; Project Managers can read only explicitly assigned projects. Creation validates Gregorian dates in Addis Ababa time, code uniqueness, objectives and reason, with confirmation, unsaved-change protection and idempotent retries. New projects start PLANNED and have no invented work or budget. Created projects become available as explicit Users and access scope choices. Dates/attendance never automatically complete a project. Linked people expose names and activity relationships only, without contact or identity-document fields.

Mock data is shared with existing portfolio/activity/budget records. Proposed live GET `/projects`, GET `/projects/{id}` and POST `/projects` contracts reject incomplete/out-of-scope or inconsistent relationships, amounts and acknowledgments. Backend endpoints, transactional enforcement, evidence file delivery and native-speaker Amharic review remain integration dependencies. Project editing is scheduled in the following batch, not exposed as a placeholder. This batch is awaiting user review and has not been pushed.


## Users table and bulk access changes

Users and access offers a remembered Table/Grid view switch, a semantic table with uniform white rows and sky-blue selected highlights, and selectable cards. Both views include expandable role/scope details, individual account links, checkbox selection, page selection and selection of all filtered accounts (up to 50). Selection remains explicit across pages and filters, with a count of selected accounts outside the visible page. Mobile uses a keyboard-accessible horizontal table scroll region. Refresh, sign-out and session/grant changes clear the selection; focus checks preserve an unfinished bulk form when authorization is unchanged.

Bulk changes support ACTIVE/SUSPENDED/INACTIVE status, preserving status, and keeping/adding/removing/replacing paired role-and-scope grants. Self/supervision scopes resolve separately for each target. A modal reviews before/after values per account, changed/unchanged counts, reason and explicit confirmation. A replacement can remove all grants only when the resulting account is not ACTIVE. Password reset, profile identity edits, employment, volunteer status and membership workflows remain separate.

Mock saves validate all targets and commit once, including account audits and credential/session revisions. Versions plus fingerprints detect changes since preview, repeated actor/key/payload requests replay their original result, and the final combined state must retain a ready global Super Admin. Unchanged accounts retain their original version/history/session. The production adapter proposes GET `/users/bulk-context?id=...` and POST `/users/bulk-access`; backend transactions, authorization, audit and session revocation remain integration requirements. The project batch is pushed as `c617e32`; this table/bulk feature is approved.

Pagination does not select accounts. Page checkboxes are remounted and synchronized with explicit account-ID selection; switching views preserves selection, while a reload clears selected accounts and retains only the view preference.


## Project maintenance and activities

The current review batch implements **PROJECT-04** (`/projects/{id}/edit`), **ACT-01** (`/activities`), and **ACT-02** (`/activities/new`), alongside a requested internal scroll-cap refinement on **PROJECT-03** (`/projects/{id}` section dropdowns keep long lists scrollable within a keyboard-accessible region up to `min(360px, 50dvh)` rather than extending the whole page). Open a project's detail page and choose **Edit project**, or open **Activities** from the shared navigation sidebar. Project editing pairs `Start date` and `End date` side by side on desktop/tablet (`1` column under `700px`), allows Super Admin and assigned Project Managers to update project metadata, Gregorian dates, and lifecycle state while displaying linked impact counts (`activities`, `activeActivities`, `openAllocations`, unsettled allowances, pending payments, available budget, assigned accounts, and linked activity date span), guards against unsafe date shrinkage or premature completion/cancellation, and records before/after diffs under `lockedOrganization` with optimistic versioning and idempotent replay. Only Super Admin may rename a project code or reopen a cancelled project.

**Activities** (`/activities`) presents authorized activities and incoming area allocations in single-row directory entries with compact status/follow-up pills, aligned headers, scoped filtering by status, area, and `Needs branch allocation`, URL-persisted filters, eight-row pagination, inline expandable detail/allocation drawers, and clickable titles linking to **Activity details** (`/activities/{id}`). **Create activity** (`/activities/new`) allows ready global Super Admin to define an activity (`OPEN` or `DRAFT`), select an optional non-closed parent project within its date window, allocate participant targets to unique active areas within `[startDate, endDate]` and expected participants, review inputs, and persist atomically. Non-`DRAFT` area allocations feed directly into Area Manager incoming queues, area impact counts, and linked project summaries.

The approved activities and branch-allocation batch adds **ACT-03** (`/activities/{id}`), **ACT-04** (`/activities/{id}/edit`), and **ALLOC-01** (`/activities/{id}/allocate`):
- **Activity details (`/activities/{id}`)**: Displays scoped activity metadata, parent project links, separate submitted vs. verified attendance counters alongside allocation/assignment totals, contextual links to edit or branch allocation, and four scrollable accordions for area/branch allocations, assigned volunteers and supervisors (redacted to supervised or own records for participants, with no PII), submitted attendance items, and audit history (redacted diffs for non-admin roles).
- **Edit activity (`/activities/{id}/edit`)**: Ready global Super Admin can revise details, side-by-side Gregorian dates, status, and area allocations while respecting linked assignment/branch dependencies (project link lock after assignments exist, no shrinking area targets/dates inside child branch allocations, blocking invalid completions/cancellations, and explicit acknowledgment before cancelling activities with downstream work), backed by Before/After review, dirty guards, optimistic versioning, and idempotent replay.
- **Allocate to branches (`/activities/{id}/allocate`)**: Ready global Super Admin and area-scoped Area Managers can distribute an allocated area's targets across active branches within `[activity.startDate, area.dueDate]` and parent target limits without dropping assigned branches or lowering targets below assigned counts; updates propagate immediately across activity lists, manager overviews, project summaries, and area/branch impacts.

## Branch progress and volunteer assignments

The approved branch-progress and assignments batch adds **ALLOC-02** (`/branch-progress`), **ASSIGN-01** (`/assignments`), and **ASSIGN-02** (`/assignments/new`):
- **Branch progress (`/branch-progress`)**: Ready global Super Admin and area-scoped Area Managers monitor placed branch targets vs. unplaced area capacity, assigned volunteer coverage, supervisor gaps, and separate submitted vs. verified attendance across activities, with URL-persisted filters, eight-row pagination, inline branch breakdown drawers, and links into `/activities/{id}/allocate`.
- **Assignments (`/assignments`)**: Role-scoped assignments directory covering Super Admin, Branch Manager, read-only Area/Volunteer/Project Managers, Field Supervisors (`supervised` variant), and Volunteers (`own` variant), with URL-persisted filtering by status (`ACTIVE`, `COMPLETED`, `TERMINATED`), branch, and `Needs Field Supervisor`, separate verified/submitted attendance figures, expandable details and history drawers, and zero PII exposure.
- **Schedule assignment (`/assignments/new`)**: Branch Managers (within assigned branches) and Super Admin assign eligible active approved branch volunteers, active Field Supervisors, and active branch facilities to open branch allocations within capacity and date bounds, with live schedule overlap detection enforcing configurable `'WARN_ALLOW'` (requiring explicit conflict confirmation) or `'BLOCK'` policy, review confirmation, dirty guards, idempotent replay, and full `J04` cross-module updates.

The approved volunteer assignment maintenance and attendance review batch adds **ASSIGN-03** (`/assignments/{id}`), **ASSIGN-04** (`/assignments/{id}/edit`), and **ATT-01** (`/attendance`):
- **Assignment details (`/assignments/{id}`)**: Displays role-scoped assignment metadata, permission-checked entity links, separate submitted/approved/pending/rejected attendance metrics, scrollable attendance and check-in records, branch capacity/schedule checks, and expandable Before/After audit history, while retaining historical supervision read access across supervisor changes and assignment endings.
- **Edit assignment (`/assignments/{id}/edit`)**: Ready Super Admin and branch-scoped Branch Managers update facility, Field Supervisor, or Gregorian dates inside parent bounds in one direct step (`Save changes`), while reserving inline confirmation (`#assignment-edit-confirm`) for irreversible `COMPLETED` or `TERMINATED` transitions. Blocks premature completion while pending attendance exists, preserves all submitted/decided attendance and historical reviewer attribution across supervisor changes or early termination, and enforces dirty-form protection, optimistic versions, and idempotent replay.
- **Attendance (`/attendance`)**: Role-scoped attendance history and review workspace supporting `global` (Super Admin with audited override reasons), `supervisor` (Field Supervisor active supervision + read-only historical supervision), `volunteer` (own records), and read-only `branch`, `area`, `volunteer_manager`, and `project` variants while denying `HR`, `FINANCE_OFFICER`, `MEMBER`, pending, and temporary accounts. Displays separate submitted vs. approved metrics and approval rate, separates aligned `Attendance` (`Present` / `File attached`), `Status` (`Pending` / `Verified` / `Rejected`), and fixed-width `Actions` columns, keeps plain check-in notes without unnecessary GPS badges or invented coordinates, allows direct row-level `Approve` (1-click for assigned Field Supervisors) and inline `Reject` (with required reason) actions exclusively on pending records under `PATCH /volunteer-attendance/{id}/verify`, handles stale `CONFLICT` reloads, and synchronizes totals across modules (`J05`).

The approved attendance submission, detail and correction batch adds **ATT-02** (`/attendance/new`), **ATT-03** (`/attendance/:id`), and **ATT-04** (`/attendance/:id/edit`):
- **Submit attendance (`/attendance/new`)**: Eligible active Volunteers (on their active assignments) and Super Admin submit one entry per assignment date within assignment schedule bounds, enforcing same-day check-in/check-out windows for `PRESENT`/`LATE`, required explanations for `ABSENT`/`EXCUSED`, optional browser location check without inventing coordinates or transmitting lat/lng (requiring an explanation note when unavailable/declined), optional file/register attachment, dirty-form protection, and idempotent submission (`POST /volunteer-attendance`, `GET /volunteer-attendance/context`).
- **Attendance details (`/attendance/:id`)**: Shows entity links, submitted hours, check-in notes, supporting documents, rejection banners, direct inline `Approve`/`Reject` decisions for pending records (`r.canReview`), contextual **`Correct and resubmit`** / **`Request correction`** links when editable, and chronological audit history (`GET /volunteer-attendance/{id}`).
- **Correct and resubmit attendance (`/attendance/:id/edit`)**: Owner Volunteers and Super Admin correct pending, rejected (`RESUBMIT` returning verification to `PENDING`), or verified records (requiring explicit re-verification confirmation so approved attendance is never silently overwritten, returning to `PENDING` with full audit trail intact via `PUT /volunteer-attendance/{id}`), blocking edits on ended assignments.

## Personnel directory and records

The approved personnel batch adds **PERSON-01** (`/personnel`), **PERSON-02** (`/personnel/:id`), and **PERSON-03** (`/personnel/:id/edit`):
- **Personnel directory (`/personnel`)**: Scoped HR (`branch`) and Super Admin (`global`) directory with four summary counters (`Total staff`, `Active`, `Needs contact`, `Needs job title`), URL-persisted search and animated filters, 8-row pagination, aligned 5-column uniform white rows (`Name & role`, `Work location`, `Employment`, `Account`, `Actions`), direct `View` and `Edit` links, and expandable inline details (staffing records only — no payroll or leave workflow).
- **Personnel details (`/personnel/:id`)**: Separates **`HR-managed details`** from **`Account-linked details (read-only)`**, adds role-gated links to `/users/:id` or `/account`, branch/area navigation, scrollable `Profile documents`, and expandable Before/After `Change history`.
- **Edit personnel (`/personnel/:id/edit`)**: 1-step `Save changes` for routine HR updates, read-only locked `Full name` for account-linked personnel (preserving account ownership and syncing live `needsContact` / job title figures into `/workspaces/hr`), inline confirmation strictly for branch transfers or `ENDED` status transitions, profile document upload (PDF/PNG/JPG <= 5 MB) and named document management, dirty-form protection, optimistic version conflict recovery, and idempotent replay (`GET /personnel`, `GET /personnel/{id}`, `PUT /personnel/{id}`).

Next planned batch: `PAY-01` (`/payments`), `PAY-02` (`/payments/new`), and `PAY-03` (`/payments/:id`).

## Organizational placement and membership

The approved organizational placement and membership batch adds **PERSON-04** (`/personnel/organization`), **MEM-01** (`/membership`), and **MEM-02** (`/membership/apply`):
- **Organization placement (`/personnel/organization`)**: Scoped HR and Super Admin placement overview reusing `GET /personnel` with four summary counters (`Branches`, `Active staff`, `Linked accounts`, `No sign-in account`), URL-persisted filters (`Area`, `Department or unit`, `Employment status`), a sticky-header responsive branch placement table (`@container` stacked mobile cards), department/unit summaries with directory deep-links, and expandable branch rosters showing read-only account status.
- **Membership overview (`/membership`)**: Scoped `VOLUNTEER` / `MEMBER` self-view and `SUPER_ADMIN` assistance mode (`?owner=`) displaying separate membership status (`NOT_A_MEMBER`, `APPLIED`, `ACTIVE_MEMBER`), application review status (`PENDING`, `RETURNED`, `APPROVED`, `REJECTED`), and payment status (`PENDING`, `SUCCESSFUL`, `FAILED`, `CANCELLED`), explicit provisional configuration and Volunteer-access-retained notices (`P04`/`P08`/`J08`), configured dues (`ETB` or `Not configured`), expiry/renewal policy states, responsive payment history table, and scrollable application history and document accordions (`GET /membership/me`).
- **Apply for membership (`/membership/apply`)**: 1-step membership application with visible category radio cards (including sample unconfigured-dues tier), active branch selector, optional phone, required statement, optional PDF/PNG/JPG or named documents, Super Admin assistance reason when applying on behalf of someone else, provisional acknowledgement, non-premature `aria-invalid` / `aria-live` validation, dirty-form guard, idempotent replay, and live sync into `/membership` and `/workspaces/member` (`POST /membership/applications`).

## Membership application details, correction and renewal

The approved membership lifecycle batch adds **MEM-03** (`/membership/applications/:id`), **MEM-04** (`/membership/applications/:id/edit`), and **MEM-05** (`/membership/renew`):
- **Application details (`/membership/applications/:id`)**: Shows separate membership and review statuses, reviewer feedback, provisional and Volunteer-access-retained notices, scrollable documents, history distinguishing `Application` vs. `Renewal`, and a `Correct and resubmit` link when returned (`GET /membership/applications/{id}`).
- **Correct membership application (`/membership/applications/:id/edit`)**: Allows updating and resubmitting returned applications (`APPLIED` / `RETURNED` -> `PENDING`) with required correction summary, category radio cards, optional documents, Super Admin assistance audit reason, dirty-form guard, optimistic versioning, and idempotent replay without overwriting prior history or Volunteer access (`PUT /membership/applications/{id}`).
- **Membership renewal (`/membership/renew`)**: Truthfully displays policy-unavailable state when renewal rules are not configured (`renewalEligible: false`) without inventing fees or expiry dates, and renders the 1-step renewal request form when enabled by configuration while preserving `ACTIVE_MEMBER` status during review (`POST /membership/renewals`).

## Membership reviews and budget overview

The approved membership reviews and budget overview batch adds **MEMREVIEW-01** (`/membership-reviews`), **MEMREVIEW-02** (`/membership-reviews/:id`), and **BUDGET-01** (`/budgets`):
- **Membership reviews (`/membership-reviews`)**: Scoped `VOLUNTEER_MANAGER` and global `SUPER_ADMIN` queue with four counters (`Total`, `Pending review`, `Returned`, `Approved`), URL-persisted search/filters (`Review status`, `Membership status`, `Branch`), 8-row pagination, responsive semantic table (`@container` stacked mobile cards), and separate `Membership` vs. `Review status` pills (`GET /membership/reviews`).
- **Membership review details (`/membership-reviews/:id`)**: Shows applicant details, Volunteer-access-retained notice, scrollable documents and history accordions, read-only state for decided records, and inline `APPROVE` / `RETURN` / `REJECT` radio cards on `PENDING` records (reason required for `RETURN`/`REJECT`, approving sets `ACTIVE_MEMBER` while preserving `VOLUNTEER` access, `CONFLICT` reload, idempotent replay) (`GET /membership/reviews/{id}`, `PATCH /membership/reviews/{id}`).
- **Budgets (`/budgets`)**: Scoped budget overview for `SUPER_ADMIN` (`canWrite: true`, linking to `Create budget`, detail, and `Edit`), `PROJECT_MANAGER` (`project` read-only), and `FINANCE_OFFICER` (`global|area|branch` read-only), displaying service-supplied ETB totals and availability verbatim without client-side re-derivation (`GET /budgets`).

The approved budget creation, detail and edit batch adds **BUDGET-02** (`/budgets/new`), **BUDGET-03** (`/budgets/:id`), and **BUDGET-04** (`/budgets/:id/edit`):
- **Create budget allocation (`/budgets/new`)**: Active global `SUPER_ADMIN` creates allocations in ETB minor units (`inputMode="decimal"`) with unique uppercase codes, project/active-branch selection, fiscal year, optional notes/reason, dirty-form guard, and idempotent replay (`GET /budgets/options`, `POST /budgets`).
- **Budget details (`/budgets/:id`)**: Scoped detail showing service-supplied ETB figures, role-gated `Open project` and `Edit budget` links, and scrollable immutable `Financial history` with `Before`/`After` diffs (`GET /budgets/{id}`).
- **Edit budget allocation (`/budgets/:id/edit`)**: Active global `SUPER_ADMIN` edits details and `ACTIVE`/`FROZEN`/`CLOSED` radio status while keeping committed funds immutable (`allocatedMinor >= committedMinor`), requiring a change reason and explicit confirmation on freezes/closures/reopens/reductions, with optimistic `version` `CONFLICT` recovery and idempotent replay (`PUT /budgets/{id}`).

## Volunteer allowances

The approved volunteer allowances batch adds **ALLOW-01** (`/allowances`), **ALLOW-02** (`/allowances/new`), and **ALLOW-03** (`/allowances/:id`):
- **Allowances (`/allowances`)**: Role-scoped queue covering `global` (`SUPER_ADMIN`), `project` (`PROJECT_MANAGER`), `finance` (`FINANCE_OFFICER`), `evidence` (`FIELD_SUPERVISOR` with amounts strictly redacted), and `own` (`VOLUNTEER` read-only), with counters, URL-persisted filters, and 8-row pagination (`GET /allowances`).
- **Request allowance (`/allowances/new`)**: Active `PROJECT_MANAGER` and `SUPER_ADMIN` draft requests or submit immediately for supervisor verification, linking project, budget (showing live ETB availability), volunteer, supervisor, and optional attendance evidence (`GET /allowances/options`, `POST /allowances`).
- **Allowance details (`/allowances/:id`)**: Enforces `P06` separation (blocking Finance Officer self-approval and noting disbursement separation; Super Admin override records an audited reason), links to `ATT-03` and `BUDGET-03`, runs `SUBMIT` / `VERIFY_EVIDENCE` / `APPROVE` / `RETURN` / `CANCEL` decisions committing linked budget funds atomically on `APPROVE`, and displays immutable `Workflow history` (`GET /allowances/{id}`, `PATCH /allowances/{id}/decision`).

## Allowance editing and payouts

The approved allowance editing and payouts batch adds **ALLOW-04** (`/allowances/:id/edit`), **PAYOUT-01** (`/payouts`), and **PAYOUT-02** (`/payouts/:id`):
- **Edit allowance (`/allowances/:id/edit`)**: Active `PROJECT_MANAGER` and `SUPER_ADMIN` update `DRAFT`/`RETURNED` requests with mandatory reason, `Keep current status` vs. `Submit for verification` radio choice, dirty-form guard, optimistic versioning, and idempotent replay (`PUT /allowances/{id}`).
- **Payouts (`/payouts`)**: Scoped queue of `APPROVED`, `PROCESSING`, `PAID`, and `FAILED` items for `FINANCE_OFFICER` and `SUPER_ADMIN`, with counters, URL-persisted filters, 8-row pagination, and capability/`P06` gating (`GET /payouts`).
- **Payout details (`/payouts/:id`)**: Enforces `P06` self-disbursement separation, blocks duplicate disbursements on `PAID`/`PROCESSING`, offers `Check status` reconciliation for `PROCESSING` transfers, persists retry `Idempotency-Key` in `sessionStorage` across uncertain/failed attempts, and logs immutable `Payout attempts` (`GET /payouts/{id}`, `POST /payouts/{id}/disburse`, `POST /payouts/{id}/reconcile`).

## Fee payments and collections

The approved fee payments and collections batch adds **PAY-01** (`/payments`), **PAY-02** (`/payments/new`), and **PAY-03** (`/payments/:id`):
- **Payments (`/payments`)**: Role-scoped history and collections for `VOLUNTEER`/`MEMBER` (own), `FINANCE_OFFICER` (scoped read/verify without initiation), and `SUPER_ADMIN` (global), with three counters (`Total records`, `Confirmed`, `Pending`), search, animated filters, URL persistence, 8-row pagination, and compact row actions (`GET /payments`).
- **Initiate payment (`/payments/new`)**: Provisional `P08` sample fee summary with visible fee and channel radio cards, explicit acknowledgement checkbox, dirty-form guard, and idempotent initiation creating `PENDING` only with `receiptNumber: null` (`GET /payments/summary`, `POST /payments`).
- **Payment details (`/payments/:id`)**: Shows `PENDING` awaiting confirmation with `Check payment status`, `SUCCESSFUL` verified receipt card with `Print receipt` (`window.print()`), and truthful `FAILED`/`CANCELLED` notes without unverified receipts (`GET /payments/{id}`, `POST /payments/{id}/verify`).

## Provider return, reports and notifications

The approved provider return, reports and notifications batch adds **PAY-04** (`/payments/return`), **REPORT-01** (`/reports`), and **NOTICE-01** (`/notifications`):
- **Payment status check (`/payments/return`)**: Ignores untrusted redirect query flags (`status`, `state`, `result`, `paid`, `receipt`), fetches authoritative state directly from the service (`paymentService.detail` / scoped reference lookup), and reuses the verified receipt view.
- **Reports (`/reports`)**: Role-scoped operational and financial metrics (with explicit attendance approval denominator and empty-denominator state), verbatim service budget availability, URL-persisted filters, and both UTF-8 BOM CSV and styled `.xlsx` Excel exports of all filtered results with formula-injection escaping (`GET /reports`).
- **Notifications (`/notifications`)**: Translated in-app inbox for all 10 active roles and permitted applicants with scoped record links and persisted read/unread state (`GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`).

## Audit log and policy settings

The final approved batch adds **AUDIT-01** (`/audit`) and **SETTINGS-01** (`/settings`):
- **Audit log (`/audit`)**: Active global `SUPER_ADMIN` append-only search across activities, assignments, attendance, personnel, memberships, budgets, allowances, payouts, payments, and policy settings, rejecting forbidden credential/blob keys, with URL filters, record links, and UTF-8 BOM CSV export (`GET /audit`).
- **Policy settings (`/settings`)**: Active global `SUPER_ADMIN` configuration for provisional `P02` registration review mode, `assignmentConflictPolicy`, `P04` renewal toggle/note, and `P08` sample fees (`ETB`), with mandatory change reason, dirty-form guard, optimistic versioning, idempotent replay, and immutable audit history (`GET /settings`, `PUT /settings`).

Proposed live endpoints `GET /projects/{id}/impact`, `PUT /projects/{id}`, `GET /activities`, `POST /activities`, `GET /activities/{id}`, `GET /activities/{id}/impact`, `PUT /activities/{id}`, `PUT /activities/{id}/allocate`, `GET /branch-progress`, `GET /assignments`, `POST /assignments`, `GET /assignments/{id}`, `GET /assignments/{id}/impact`, `PUT /assignments/{id}`, `GET /volunteer-attendance`, `GET /volunteer-attendance/context`, documented `POST /volunteer-attendance`, `GET /volunteer-attendance/{id}`, `PUT /volunteer-attendance/{id}`, documented `PATCH /volunteer-attendance/{id}/verify`, `GET /personnel`, `GET /personnel/{id}`, `PUT /personnel/{id}`, `GET /membership/me`, `POST /membership/applications`, `GET /membership/applications/{id}`, `PUT /membership/applications/{id}`, `POST /membership/renewals`, `GET /membership/reviews`, `GET /membership/reviews/{id}`, `PATCH /membership/reviews/{id}`, `GET /budgets`, `GET /budgets/options`, `GET /budgets/{id}`, `POST /budgets`, `PUT /budgets/{id}`, `GET /allowances`, `GET /allowances/options`, `GET /allowances/{id}`, `POST /allowances`, `PUT /allowances/{id}`, `PATCH /allowances/{id}/decision`, `GET /payouts`, `GET /payouts/{id}`, `POST /payouts/{id}/disburse`, `POST /payouts/{id}/reconcile`, `GET /payments`, `GET /payments/summary`, `GET /payments/{id}`, `POST /payments`, `POST /payments/{id}/verify`, `GET /reports`, `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `GET /audit`, `GET /settings`, and `PUT /settings` are wired with strict DTO/scope validation and no synthetic fallback; backend implementation, confirmed membership/budget/finance/payment/governance policy rules, Email/SMS delivery, and native Amharic review remain open integration dependencies.

## Backend gap-closure review batch 1 (approved)

Following a read-only crosscheck against `origin/Dev` (`9d0612e`, backend unmodified; email verification skipped per team leader confirmation), Batch 1 is approved on `origin/eyob`:
- **Organizations (`/organizations`)**: Active global `SUPER_ADMIN` directory with inline create/edit, `ACTIVE`/`INACTIVE` status toggle, duplicate-code check, optimistic version conflict handling, and idempotent replay (`/organizations`).
- **Project tasks (`/projects/:projectId/tasks`)**: Project task directory linked to departments, priorities, optional dates, and expected deliverables; editable by assigned `PROJECT_MANAGER` and global `SUPER_ADMIN`, read-only for other permitted managers/supervisors (`/api/v1/projects/{projectId}/tasks`).
- **Supervised tasks (`/tasks/supervised`)**: Delegated task queue for `FIELD_SUPERVISOR` (own) and global `SUPER_ADMIN` (all) with inline expandable eligible volunteer lookup (`/api/v1/tasks/supervised`, `/api/v1/tasks/{taskId}/eligible-volunteers`).

## Backend gap-closure review batch 2 (approved)

Batch 2 is approved on `origin/eyob`, matching `origin/Dev` task delegation, assignment, and progress contracts:
- **Task supervisors (`/tasks/:taskId/supervisors`)**: Active supervisor summary, inline assign/reassign form, and preserved delegation history (`/api/v1/tasks/{taskId}/supervisor-assignments`).
- **Task assignments (`/task-assignments`)**: Scoped volunteer task assignment queue with inline creation, duplicate guard, progress bars, and `PENDING -> IN_PROGRESS -> COMPLETED` transitions (`/api/v1/task-assignments`).
- **Task progress (`/task-assignments/:taskAssignmentId/progress`)**: Volunteer progress submission form (with modernized evidence file upload) and Field Supervisor `Approve` / `Request revision` review cards (`/api/v1/task-assignments/{taskAssignmentId}/progress`, `/api/v1/task-progress/{submissionId}/review`).

## Backend gap-closure review batch 3 (approved)

Batch 3 is approved on `origin/eyob`, matching `origin/Dev` progress and performance-evaluation contracts:
- **My task progress (`/task-progress/my`)**: Volunteer own progress submissions with progress bars, evidence chips, and supervisor feedback (`/api/v1/task-progress/my`).
- **Performance evaluations (`/performance-evaluations`)**: Role-scoped evaluations list (`AREA_MANAGER`, `PROJECT_MANAGER`, `FIELD_SUPERVISOR`, `SUPER_ADMIN`; own-only `/my` for `VOLUNTEER`) with average rating, filters, and equal-width row actions (`/api/v1/performance-evaluations`).
- **Submit evaluation (`/task-assignments/:taskAssignmentId/evaluations`)**: 1–10 pill rating selector, feedback/strengths/improvements form, versioned resubmission on `RETURNED_FOR_REVISION`, and immutable version/review history (`/api/v1/task-assignments/{taskAssignmentId}/evaluations`).

## Backend gap-closure review batch 4 (approved)

Batch 4 is approved on `origin/eyob`, matching `origin/Dev` evaluation review and attendance endpoints, plus styled Excel (`.xlsx`) exports and the shared `<DatePicker>` control:
- **Evaluation details (`/performance-evaluations/:evaluationId`)**: Full version/review history with inline `Confirm evaluation` / `Return for revision` decision form for `AREA_MANAGER`, assigned `PROJECT_MANAGER`, and global `SUPER_ADMIN` (`/api/v1/performance-evaluations/{id}/review`).
- **Today's attendance (`/attendance/today`)**: `Africa/Addis_Ababa` local-date quick check-in for active `VOLUNTEER` (`POST /api/v1/volunteer-attendance/mark`) with read-only overview for `FIELD_SUPERVISOR` and `BRANCH_MANAGER`.
- **Attendance reports (`/attendance/reports`)**: Filtered project/volunteer/date attendance report with verification rate denominator, status breakdown, and both UTF-8 BOM CSV and styled `.xlsx` Excel exports (`/api/v1/volunteer-attendance/reports/...`).
- **Shared calendar picker (`DatePicker`)**: All `19` native `<input type="date">` inputs across `11` pages/forms now use the bilingual `src/components/DatePicker.tsx` control with selective Month/Year dropdowns, arrow-key navigation, `Today` / `1st of month` / `Month end` / `Clear` quick chips, readable Gregorian previews, and direct `YYYY-MM-DD` typing.

## Backend gap-closure review batch 5 (approved)

Batch 5 is approved on `origin/eyob`, matching `origin/Dev` finance and payment dashboard endpoints:
- **Finance dashboard (`/finance/dashboard`)**: Currency-grouped allowance summary (`GET /api/finance/allowances/dashboard`), payment summary (`GET /api/finance/payments/dashboard`), Excel (`.xlsx`) and UTF-8 BOM CSV exports, permission-filtered shortcut pills with `Back to finance dashboard` links on target pages (`?origin=finance-dashboard` on `Budgets`, `Allowances`, `Payouts`, `Payments`, and `Reports`), and interactive forwarded allowance review queue (`GET /api/finance/allowances/finance-queue`, `POST .../finance-approve`, `POST .../finance-reject`) with P06 self-approval restriction and inline rejection reason validation. Read-only access for `AREA_MANAGER`, `BRANCH_MANAGER`, and `HR`; write queue for `FINANCE_OFFICER` and global `SUPER_ADMIN`.

## Backend gap-closure review batch 6 (approved)

Following PR #31 on `origin/Dev` (`232044c`, backend unmodified), Batch 6 is approved on `origin/eyob`:
- **My allowance requests (`/allowances/my`)**: Volunteer self-service allowance submission tied to eligible active assignments with idempotency keys, totals, and expandable supervisor/finance review history (`GET /api/volunteers/me/allowances/assignments`, `GET / POST /api/volunteers/me/allowances`).
- **Project requests (`/volunteer-project-requests`)**: Volunteer project preference review queue with status filter, inline approve/deploy form (branch, optional facility, supervisor, custom bilingual `<DatePicker>` dates), and inline reject form with required reason. Read-only for `HR`, `AREA_MANAGER`, `BRANCH_MANAGER`, and `VOLUNTEER_MANAGER`; write access for `FIELD_SUPERVISOR` and global `SUPER_ADMIN` (`GET /api/volunteer-project-requests`, `POST /:id/approve`, `POST /:id/reject`).
- **Volunteer profiles (`/volunteer-profiles`)**: Volunteer directory with `All profiles` / `Unassigned only` toggle, search, department/project filters, and expandable contact, skills, and deployment history (`GET /api/volunteers/profiles`, `GET /api/volunteers/profiles/unassigned`).
