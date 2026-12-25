import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { financeDashboardService } from '../mocks/finance-dashboard'
import { organizationBudgets, organizationKey, readOrganization } from '../mocks/organization-store'
import { financeDashboardCopy } from '../features/finance/dashboardCopy'
import {
  buildAllowanceDashboard,
  buildFinanceDashboardCsv,
  buildPaymentDashboard,
  canReadFinanceDashboard,
  canReviewFinanceQueue,
  mapAllowanceDashboardDto,
  mapFinanceQueueDto,
  mapPaymentDashboardDto,
  validateFinanceRejectReason,
} from '../services/contracts/finance-dashboard'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('FIN-DASH-01 permissions, aggregation, workflow, CSV safety, and DTO mappers', () => {
  it('enforces origin/Dev FINANCE_REPORT_VIEW and FINANCE_ALLOWANCE_REVIEW roles across all accounts', async () => {
    await expect(financeDashboardService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const admin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canReadFinanceDashboard(acc)).toBe(
        ready && (admin || acc.grants.some(g => ['FINANCE_OFFICER', 'AREA_MANAGER', 'BRANCH_MANAGER', 'HR'].includes(g.role))),
      )
      expect(canReviewFinanceQueue(acc)).toBe(
        ready && (admin || acc.grants.some(g => g.role === 'FINANCE_OFFICER')),
      )
    }

    // Denied role cannot read
    await login('volunteer@example.test')
    await expect(financeDashboardService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await authService.signOut()

    // HR can read dashboard summary but cannot review queue
    await login('hr@example.test')
    const hrDash = await financeDashboardService.load()
    expect(hrDash.canReviewQueue).toBe(false)
    expect(hrDash.queue).toEqual([])
    expect(hrDash.allowanceDashboard.totalRequests).toBeGreaterThan(0)
    await expect(financeDashboardService.approve({ id: 'synthetic-allowance-1', idempotencyKey: 'hr-block-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('aggregates multi-currency summaries, isolates branch scope, commits budget on approve, enforces P06 self-approval block, and replays idempotently', async () => {
    const multiAllow = buildAllowanceDashboard([
      { currency: 'etb', amount: 100.25, status: 'SUBMITTED' },
      { currency: 'ETB', amount: 200.5, status: 'FINANCE_APPROVED' },
      { currency: 'USD', amount: 50, status: 'FORWARDED_TO_FINANCE' },
    ])
    expect(multiAllow.totalRequests).toBe(3)
    expect(multiAllow.currencies.map(c => c.currency)).toEqual(['ETB', 'USD'])
    expect(multiAllow.currencies[0]!.approvedAmount).toBe(200.5)
    expect(multiAllow.currencies[0]!.totalRequestedAmount).toBe(300.75)

    const multiPay = buildPaymentDashboard([
      { currency: 'ETB', amount: 150, status: 'VERIFIED' },
      { currency: 'ETB', amount: 50, status: 'PENDING' },
    ])
    expect(multiPay.totalPayments).toBe(2)
    expect(multiPay.currencies[0]!.verifiedAmount).toBe(150)

    await login('finance.officer@example.test')
    const beforeDash = await financeDashboardService.load()
    expect(beforeDash.canReviewQueue).toBe(true)
    // Out-of-scope allowance excluded for branch Finance Officer
    expect(beforeDash.queue.some(q => q.id === 'synthetic-allowance-outside')).toBe(false)
    // Own request shows selfRequestBlocked=true
    const ownReq = beforeDash.queue.find(q => q.id === 'synthetic-allowance-own-request')
    expect(ownReq?.selfRequestBlocked).toBe(true)
    expect(ownReq?.canApprove).toBe(false)
    await expect(
      financeDashboardService.approve({ id: 'synthetic-allowance-own-request', idempotencyKey: 'self-block' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const budgetBefore = organizationBudgets(readOrganization()).find(b => b.id === 'synthetic-budget-a')!
    const target = beforeDash.queue.find(q => q.id === 'synthetic-allowance-1')!
    expect(target.canApprove).toBe(true)

    const key = 'fin-approve-key-1'
    const approved = await financeDashboardService.approve({ id: target.id, version: target.version, idempotencyKey: key })
    expect(approved.status).toBe('FINANCE_APPROVED')
    expect(approved.replayed).toBe(false)
    const replayed = await financeDashboardService.approve({ id: target.id, version: target.version, idempotencyKey: key })
    expect(replayed.replayed).toBe(true)

    const budgetAfter = organizationBudgets(readOrganization()).find(b => b.id === 'synthetic-budget-a')!
    expect(budgetAfter.committedMinor).toBe(budgetBefore.committedMinor + Math.round(target.amount * 100))

    // Reject validates reason length and transitions forwarded request
    expect(validateFinanceRejectReason('no')).toBe('reasonInvalid')
    const rej = await financeDashboardService.reject({
      id: 'synthetic-allowance-own-request',
      reason: 'Missing supporting outreach attendance register.',
      idempotencyKey: 'fin-reject-key-1',
    })
    expect(rej.status).toBe('FINANCE_REJECTED')

    const afterDash = await financeDashboardService.load()
    expect(afterDash.queue.some(q => q.id === 'synthetic-allowance-1')).toBe(false)
    expect(afterDash.queue.some(q => q.id === 'synthetic-allowance-own-request')).toBe(false)
  })

  it('escapes CSV formulas and preserves exact EN/AM copy keys without Ethiopic full stops', () => {
    expect(Object.keys(financeDashboardCopy.en).sort()).toEqual(Object.keys(financeDashboardCopy.am).sort())
    for (const val of Object.values(financeDashboardCopy.am)) {
      expect(val).not.toContain('።')
    }

    const csv = buildFinanceDashboardCsv(
      {
        identity: accounts[0]!,
        ownerId: 'u1',
        complete: true,
        generatedAt: '2026-12-22T12:00:00Z',
        timezone: 'Africa/Addis_Ababa',
        canReviewQueue: true,
        allowanceDashboard: buildAllowanceDashboard([]),
        paymentDashboard: buildPaymentDashboard([]),
        queue: [{
          id: 'a1',
          title: '=SUM(A1:A2)',
          volunteerName: '+cmd',
          projectName: 'P',
          branchName: 'B',
          amount: 120,
          currency: 'ETB',
          reason: 'ok',
          status: 'FORWARDED_TO_FINANCE',
          submittedAt: '2026-12-22T09:00:00Z',
          version: 1,
          canApprove: true,
          canReject: true,
          selfRequestBlocked: false,
          href: '/allowances/a1',
        }],
      },
      { section: 'Section', currency: 'Currency', statusOrMetric: 'Metric', count: 'Count', amount: 'Amount' },
      { generatedLabel: 'Generated', timezoneLabel: 'Timezone', allowancesLabel: 'Allowances', paymentsLabel: 'Payments', queueLabel: 'Queue' },
      s => s,
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain("'=SUM(A1:A2)")
    expect(csv).not.toContain('"=SUM')
  })

  it('maps origin/Dev DTOs strictly and fails closed on invalid objects', () => {
    const ad = mapAllowanceDashboardDto({
      totalRequests: 2,
      currencies: [{ currency: 'etb', requestCount: 2, totalRequestedAmount: 500, approvedAmount: 200, statusCounts: { SUBMITTED: 1, FINANCE_APPROVED: 1 } }],
    })
    expect(ad.currencies[0]!.currency).toBe('ETB')
    expect(ad.currencies[0]!.statusCounts.FINANCE_APPROVED).toBe(1)

    const pd = mapPaymentDashboardDto({
      totalPayments: 3,
      currencies: [{ currency: 'ETB', totalPayments: 3, verifiedAmount: 300, statusCounts: { VERIFIED: 2, PENDING: 1 } }],
    })
    expect(pd.currencies[0]!.statusCounts.VERIFIED).toBe(2)

    const q = mapFinanceQueueDto([{ id: 'q1', amount: '250.5', currency: 'ETB', status: 'FORWARDED_TO_FINANCE', reason: 'Per diem' }], true)
    expect(q[0]!.amount).toBe(250.5)
    expect(q[0]!.canApprove).toBe(true)

    expect(() => mapAllowanceDashboardDto('invalid')).toThrow()
    expect(() => mapFinanceQueueDto([{ amount: 10 }], true)).toThrow()
  })
})
