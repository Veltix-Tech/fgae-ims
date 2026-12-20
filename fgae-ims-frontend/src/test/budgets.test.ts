import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { budgetService } from '../mocks/budgets'
import { budgetCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canReadBudgetRecord,
  canReadBudgets,
  canWriteBudgets,
  mapBudgets,
} from '../services/contracts/budgets'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('BUDGET-01 scoped budget overview', () => {
  it('enforces all 10 role permissions, project/branch scope isolation, and secret exclusion', async () => {
    await expect(budgetService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = ready && acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      const expectedRead =
        ready &&
        (isAdmin ||
          acc.grants.some(
            g =>
              (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project') ||
              (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch'].includes(g.scope.kind)),
          ))
      expect(canReadBudgets(acc)).toBe(expectedRead)
      expect(canWriteBudgets(acc)).toBe(isAdmin)
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'volunteer@example.test',
      'member@example.test',
      'multi.role@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(budgetService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('super.admin@example.test')
    const adminSnap = await budgetService.load()
    expect(adminSnap.canWrite).toBe(true)
    expect(adminSnap.records).toHaveLength(2)
    expect(adminSnap.totals.count).toBe(2)
    expect(adminSnap.totals.availableMinor).toBe(370000)
    expect(JSON.stringify(adminSnap)).not.toMatch(/password|salt|digest|token/)

    await login('project.manager@example.test')
    const pmSnap = await budgetService.load()
    expect(pmSnap.canWrite).toBe(false)
    expect(pmSnap.records).toHaveLength(1)
    expect(pmSnap.records[0]?.code).toBe('BUD-DEMO-A')
    expect(pmSnap.records[0]?.availableMinor).toBe(250000)
    expect(pmSnap.totals.availableMinor).toBe(250000)

    await login('finance.officer@example.test')
    const finSnap = await budgetService.load()
    expect(finSnap.canWrite).toBe(false)
    expect(finSnap.records).toHaveLength(1)
    expect(finSnap.records[0]?.branchId).toBe('fictional-branch-a')

    const pm = accounts.find(a => a.email === 'project.manager@example.test')!
    expect(canReadBudgetRecord(pm, { projectId: 'fictional-project-a', branchId: 'fictional-branch-a', areaId: 'fictional-area-a' })).toBe(true)
    expect(canReadBudgetRecord(pm, { projectId: 'fictional-project-b', branchId: 'fictional-branch-b', areaId: 'fictional-area-b' })).toBe(false)
  })

  it('trusts service-supplied availability/totals without re-deriving and checks EN/AM copy parity', async () => {
    const pm = accounts.find(a => a.email === 'project.manager@example.test')!
    const livePayload = {
      ownerId: pm.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      canWrite: false,
      totals: {
        count: 1,
        allocatedMinor: 500000,
        committedMinor: 100000,
        // Intentionally differs from allocated - committed (e.g., pending holds/adjustments on backend)
        availableMinor: 315000,
      },
      projects: [{ id: 'fictional-project-a', name: 'Live project A' }],
      branches: [{ id: 'fictional-branch-a', name: 'Live branch A' }],
      records: [{
        id: 'live-budget-1',
        code: 'BUD-LIVE-1',
        title: 'Outreach reserve',
        projectId: 'fictional-project-a',
        projectName: 'Live project A',
        branchId: 'fictional-branch-a',
        branchName: 'Live branch A',
        areaId: 'fictional-area-a',
        areaName: 'Live area A',
        allocatedMinor: 500000,
        committedMinor: 100000,
        availableMinor: 315000,
        currency: 'ETB' as const,
        status: 'ACTIVE' as const,
        fiscalYear: '2026',
        notes: 'Service-adjusted availability.',
        version: 2,
        updatedAt: '2026-12-20T08:00:00Z',
      }],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: livePayload }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const raw = await client.organization('/budgets', 'GET')
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/budgets')
    const mapped = mapBudgets(raw, pm)
    expect(mapped.records[0]?.availableMinor).toBe(315000)
    expect(mapped.totals.availableMinor).toBe(315000)

    // Reject out-of-scope record, tampered write flag, wrong currency, or secret leak
    expect(() => mapBudgets({ ...livePayload, canWrite: true }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...livePayload.records[0]!, projectId: 'fictional-project-b' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...livePayload.records[0]!, currency: 'USD' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...livePayload.records[0]!, token: 'secret' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, totals: { ...livePayload.totals, count: 2 } }, pm)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(budgetCopy.am).sort()).toEqual(Object.keys(budgetCopy.en).sort())
    expect(JSON.stringify(budgetCopy.am)).not.toContain('።')
  })
})
