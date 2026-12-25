import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { reportService } from '../mocks/reports'
import { notificationService } from '../mocks/notifications'
import { organizationKey } from '../mocks/organization-store'
import { paymentReturnCopy } from '../features/finance/copy'
import { reportCopy } from '../features/reports/copy'
import { notificationCopy } from '../features/notifications/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  buildReportCsv,
  canReadReports,
  csvCell,
  mapReports,
} from '../services/contracts/reports'
import {
  canReadNotifications,
  mapNotificationRead,
  mapNotifications,
} from '../services/contracts/notifications'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('PAY-04, REPORT-01, and NOTICE-01 contracts, permissions, CSV safety, and persistence', () => {
  it('enforces report permissions across all 10 roles and calculates approval rates truthfully', async () => {
    await expect(reportService.load({})).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    const allowedRoles = new Set([
      'SUPER_ADMIN',
      'HR',
      'AREA_MANAGER',
      'BRANCH_MANAGER',
      'VOLUNTEER_MANAGER',
      'PROJECT_MANAGER',
      'FINANCE_OFFICER',
    ])
    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const expected =
        ready &&
        (acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global') ||
          acc.grants.some(g => allowedRoles.has(g.role) && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)))
      expect(canReadReports(acc)).toBe(expected)
    }

    for (const email of ['field.supervisor@example.test', 'volunteer@example.test', 'member@example.test', 'pending@example.test', 'first.volunteer@example.test']) {
      await login(email)
      await expect(reportService.load({})).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('super.admin@example.test')
    const full = await reportService.load({})
    expect(full.rows.length).toBeGreaterThan(0)
    expect(full.budgets.length).toBeGreaterThan(0)
    expect(full.metrics.attendanceTotal).toBeGreaterThan(0)
    expect(full.metrics.confirmedCollectionsMinor).toBe(30000)

    // Empty-denominator state returns null rate (never NaN or fake 0%)
    const emptyAtt = await reportService.load({ from: '2030-01-01', to: '2030-01-31' })
    expect(emptyAtt.metrics.attendanceTotal).toBe(0)
    expect(emptyAtt.metrics.attendanceApprovalRate).toBeNull()

    // HR does not receive finance collections/payout totals
    await login('hr@example.test')
    const hrReport = await reportService.load({})
    expect(hrReport.metrics.confirmedCollectionsMinor).toBeNull()
    expect(hrReport.metrics.confirmedPayoutsMinor).toBeNull()
    expect(hrReport.rows.some(r => r.module === 'PERSONNEL')).toBe(true)

    // CSV formula-injection neutralization and UTF-8 BOM
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(csvCell('+123')).toBe("'+123")
    expect(csvCell('Hello, "world"')).toBe('"Hello, ""world"""')
    const csv = buildReportCsv({
      snapshot: full,
      headers: {
        module: 'Module',
        title: 'Record',
        scope: 'Scope',
        date: 'Date',
        status: 'Status',
        amount: 'Amount',
        currency: 'Currency',
      },
      meta: {
        generatedLabel: 'Generated',
        timezoneLabel: 'Timezone',
        currencyLabel: 'Currency',
        filtersLabel: 'Filters',
        rowsLabel: 'Rows',
        filtersValue: 'None',
      },
      moduleLabel: m => m,
      statusLabel: s => s,
    })
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('Africa/Addis_Ababa')
    expect(csv).toContain('ETB')
  })

  it('derives scoped notifications, allows applicants, persists read state, and rolls back on quota errors', async () => {
    await expect(notificationService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const expected = !acc.mustChangePassword && (acc.accountState === 'ACTIVE' || acc.accountState === 'PENDING')
      expect(canReadNotifications(acc)).toBe(expected)
    }

    await login('pending@example.test')
    const applicantNotices = await notificationService.load()
    expect(applicantNotices.items.length).toBeGreaterThanOrEqual(1)
    expect(applicantNotices.items.every(i => i.category === 'APPLICATION')).toBe(true)

    await login('volunteer@example.test')
    const before = await notificationService.load()
    expect(before.unreadCount).toBeGreaterThan(0)
    const firstId = before.items[0]!.id

    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(notificationService.markRead(firstId)).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await notificationService.load()).items.find(i => i.id === firstId)!.read).toBe(false)

    const marked = await notificationService.markRead(firstId)
    expect(marked.unreadCount).toBe(before.unreadCount - 1)
    expect((await notificationService.load()).items.find(i => i.id === firstId)!.read).toBe(true)

    const allRead = await notificationService.markAllRead()
    expect(allRead.unreadCount).toBe(0)
    expect((await notificationService.load()).unreadCount).toBe(0)

    await login('first.volunteer@example.test')
    await expect(notificationService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('validates live AuthClient mappers and verifies EN/AM copy parity with zero Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const reportSnap = {
      ownerId: admin.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      timezone: 'Africa/Addis_Ababa' as const,
      currency: 'ETB' as const,
      filters: { from: '', to: '', area: '', branch: '', facility: '', project: '', status: '' },
      options: { areas: [], branches: [], facilities: [], projects: [] },
      metrics: {
        activeVolunteers: 3,
        applicationsAwaitingReview: 1,
        activeAssignments: 2,
        attendancePending: 1,
        attendanceVerified: 1,
        attendanceRejected: 0,
        attendanceTotal: 2,
        attendanceApprovalRate: 50,
        pendingAllowances: 2,
        confirmedCollectionsMinor: 30000,
        confirmedPayoutsMinor: 40000,
      },
      budgets: [],
      rows: [{ id: 'r1', module: 'PAYMENTS' as const, title: 'Dues', scopeLabel: 'Branch A', date: '2026-12-01', status: 'SUCCESSFUL', amountMinor: 15000, currency: 'ETB' as const, href: '/payments/r1' }],
    }
    const noticeSnap = {
      ownerId: admin.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      unreadCount: 1,
      items: [{
        id: 'n1',
        category: 'PAYMENT' as const,
        kind: 'PAYMENT_CONFIRMED' as const,
        params: { title: 'Dues', status: 'SUCCESSFUL', amountMinor: 15000, reference: 'RCT-1' },
        createdAt: '2026-12-20T09:00:00Z',
        read: false,
        href: '/payments/r1',
      }],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: reportSnap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: noticeSnap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { unreadCount: 0, readIds: ['n1'] } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawRep = await client.organization('/reports', 'GET')
    const rawNot = await client.organization('/notifications', 'GET')
    const rawRead = await client.organization('/notifications/n1/read', 'POST', { idempotencyKey: 'k1' })
    expect(mapReports(rawRep, admin).rows).toHaveLength(1)
    expect(mapNotifications(rawNot, admin).items).toHaveLength(1)
    expect(mapNotificationRead(rawRead, admin).unreadCount).toBe(0)

    // Reject javascript: href in live notification payload
    expect(() => mapNotifications({ ...noticeSnap, items: [{ ...noticeSnap.items[0]!, href: 'javascript:alert(1)' }] }, admin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(paymentReturnCopy.am).sort()).toEqual(Object.keys(paymentReturnCopy.en).sort())
    expect(Object.keys(reportCopy.am).sort()).toEqual(Object.keys(reportCopy.en).sort())
    expect(Object.keys(notificationCopy.am).sort()).toEqual(Object.keys(notificationCopy.en).sort())
    expect(JSON.stringify(paymentReturnCopy.am)).not.toContain('።')
    expect(JSON.stringify(reportCopy.am)).not.toContain('።')
    expect(JSON.stringify(notificationCopy.am)).not.toContain('።')
  })
})
