import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { budgetService } from '../mocks/budgets'
import { portfolioService } from '../mocks/portfolio'
import { organizationKey } from '../mocks/organization-store'
import { budgetCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  budgetCreateBlocked,
  budgetEditBlocked,
  budgetEditNeedsConfirm,
  canReadBudgetRecord,
  canReadBudgets,
  canWriteBudgets,
  formatEtbInput,
  mapBudgetDetail,
  mapBudgetOptions,
  mapBudgets,
  mapBudgetSaved,
  parseEtbMinor,
  validateBudgetCreate,
  validateBudgetEdit,
} from '../services/contracts/budgets'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('BUDGET-01..04 scoped budget overview, create, detail and edit', () => {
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
      await expect(budgetService.options()).rejects.toMatchObject({ code: 'FORBIDDEN' })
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
    await expect(budgetService.options()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(budgetService.detail('synthetic-budget-b')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(budgetService.detail('missing-budget')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const pmDetail = await budgetService.detail('synthetic-budget-a')
    expect(pmDetail.canWrite).toBe(false)
    expect(pmDetail.options).toBeUndefined()

    await login('finance.officer@example.test')
    const finSnap = await budgetService.load()
    expect(finSnap.canWrite).toBe(false)
    expect(finSnap.records).toHaveLength(1)
    expect(finSnap.records[0]?.branchId).toBe('fictional-branch-a')
    await expect(budgetService.detail('synthetic-budget-b')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const pm = accounts.find(a => a.email === 'project.manager@example.test')!
    expect(canReadBudgetRecord(pm, { projectId: 'fictional-project-a', branchId: 'fictional-branch-a', areaId: 'fictional-area-a' })).toBe(true)
    expect(canReadBudgetRecord(pm, { projectId: 'fictional-project-b', branchId: 'fictional-branch-b', areaId: 'fictional-area-b' })).toBe(false)
  })

  it('supports BUDGET-02 create -> BUDGET-03 detail -> BUDGET-04 edit with currency validation, immutable history, conflict guards and replay', async () => {
    expect(parseEtbMinor('4000.50')).toBe(400050)
    expect(parseEtbMinor('0.05')).toBe(5)
    expect(parseEtbMinor('1200')).toBe(120000)
    expect(parseEtbMinor('-10')).toBeNull()
    expect(parseEtbMinor('10.123')).toBeNull()
    expect(parseEtbMinor('1,000')).toBeNull()
    expect(formatEtbInput(400050)).toBe('4000.50')

    await login('super.admin@example.test')
    const opts = await budgetService.options()
    expect(opts.projects.length).toBeGreaterThanOrEqual(2)
    expect(opts.branches.length).toBeGreaterThanOrEqual(2)

    expect(budgetCreateBlocked({ code: 'x', title: 'Valid title', projectId: 'fictional-project-a', branchId: 'fictional-branch-a', allocatedMinor: 50000, fiscalYear: '2026', notes: '', reason: '' })).toBe('invalidCode')
    expect(budgetCreateBlocked({ code: 'BUD-OK-1', title: 'ab', projectId: 'fictional-project-a', branchId: 'fictional-branch-a', allocatedMinor: 50000, fiscalYear: '2026', notes: '', reason: '' })).toBe('invalidTitle')
    expect(budgetCreateBlocked({ code: 'BUD-OK-1', title: 'Valid title', projectId: 'fictional-project-a', branchId: 'fictional-branch-a', allocatedMinor: 0, fiscalYear: '2026', notes: '', reason: '' })).toBe('invalidAmount')
    expect(budgetCreateBlocked({ code: 'BUD-OK-1', title: 'Valid title', projectId: 'fictional-project-a', branchId: 'fictional-branch-a', allocatedMinor: 50000, fiscalYear: '99', notes: '', reason: '' })).toBe('invalidYear')

    // Duplicate code rejected
    await expect(budgetService.create({
      code: 'bud-demo-a',
      title: 'Duplicate code check',
      projectId: 'fictional-project-a',
      branchId: 'fictional-branch-a',
      allocatedMinor: 100000,
      fiscalYear: '2026',
      notes: '',
      reason: '',
      idempotencyKey: 'bud-dup-1',
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Create new allocation on project A -> syncs into project-manager portfolio availableMinor
    const createInput = validateBudgetCreate({
      code: 'BUD-2026-NEW',
      title: 'Community reserve fund',
      projectId: 'fictional-project-a',
      branchId: 'fictional-branch-a',
      allocatedMinor: 150000,
      fiscalYear: '2026',
      notes: 'Reserve for outreach logistics.',
      reason: 'Approved FY2026 reserve.',
      idempotencyKey: 'bud-create-1',
    })
    const created = await budgetService.create(createInput)
    expect(created.replayed).toBe(false)
    expect(created.record.code).toBe('BUD-2026-NEW')
    expect(created.record.committedMinor).toBe(0)
    expect(created.record.availableMinor).toBe(150000)
    expect(created.history).toHaveLength(1)
    expect(created.history[0]?.action).toBe('CREATE')

    // Replay returns identical result; mismatched payload throws CONFLICT
    const createReplay = await budgetService.create(createInput)
    expect(createReplay.replayed).toBe(true)
    await expect(budgetService.create({ ...createInput, title: 'Different title' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Project A availability reflects both seeded (250000) + new (150000) = 400000
    const portfolio = await portfolioService.load('project-manager')
    expect(portfolio.overview.projects.find(p => p.id === 'fictional-project-a')?.availableMinor).toBe(400000)

    // Edit guards on seeded allocation with committedMinor = 150000
    const detailA = await budgetService.detail('synthetic-budget-a')
    expect(budgetEditBlocked({
      code: detailA.record.code,
      title: detailA.record.title,
      projectId: detailA.record.projectId,
      branchId: detailA.record.branchId,
      allocatedMinor: 100000,
      status: 'ACTIVE',
      fiscalYear: '2026',
      notes: '',
      reason: 'Attempting reduction below committed.',
    }, detailA.record, true)).toBe('belowCommitted')

    expect(budgetEditNeedsConfirm(detailA.record, { status: 'FROZEN', allocatedMinor: 400000 })).toBe(true)
    expect(budgetEditBlocked({
      code: detailA.record.code,
      title: detailA.record.title,
      projectId: detailA.record.projectId,
      branchId: detailA.record.branchId,
      allocatedMinor: 400000,
      status: 'FROZEN',
      fiscalYear: '2026',
      notes: '',
      reason: 'Temporary freeze pending review.',
    }, detailA.record, false)).toBe('confirmRequired')

    // Storage rollback leaves record unchanged
    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(budgetService.update({
        id: detailA.record.id,
        version: detailA.record.version,
        code: detailA.record.code,
        title: 'Should roll back',
        projectId: detailA.record.projectId,
        branchId: detailA.record.branchId,
        allocatedMinor: 450000,
        status: 'ACTIVE',
        fiscalYear: '2026',
        notes: '',
        reason: 'Rollback verification edit.',
        idempotencyKey: 'bud-rollback-1',
      })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await budgetService.detail('synthetic-budget-a')).record.version).toBe(1)

    // Valid edit FREEZE + increase allocation appends immutable before/after history
    const editInput = validateBudgetEdit({
      id: detailA.record.id,
      version: detailA.record.version,
      code: detailA.record.code,
      title: 'Demo outreach allocation revised',
      projectId: detailA.record.projectId,
      branchId: detailA.record.branchId,
      allocatedMinor: 450000,
      status: 'FROZEN',
      fiscalYear: '2026',
      notes: 'Temporarily frozen while adding reserve.',
      reason: 'Added reserve and froze during quarterly check.',
      idempotencyKey: 'bud-edit-1',
    })
    const updated = await budgetService.update(editInput)
    expect(updated.replayed).toBe(false)
    expect(updated.record.version).toBe(2)
    expect(updated.record.status).toBe('FROZEN')
    expect(updated.record.committedMinor).toBe(150000)
    expect(updated.record.availableMinor).toBe(300000)
    expect(updated.history).toHaveLength(2)
    expect(updated.history[1]?.action).toBe('FREEZE')
    expect(updated.history[1]?.before?.allocatedMinor).toBe(400000)
    expect(updated.history[1]?.after?.allocatedMinor).toBe(450000)

    // Replay & stale version check
    expect((await budgetService.update(editInput)).replayed).toBe(true)
    await expect(budgetService.update({ ...editInput, idempotencyKey: 'bud-stale-1' })).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('trusts service-supplied availability/totals without re-deriving and checks EN/AM copy parity', async () => {
    const pm = accounts.find(a => a.email === 'project.manager@example.test')!
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const liveRecord = {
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
    }
    const livePayload = {
      ownerId: pm.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      canWrite: false,
      totals: { count: 1, allocatedMinor: 500000, committedMinor: 100000, availableMinor: 315000 },
      projects: [{ id: 'fictional-project-a', name: 'Live project A' }],
      branches: [{ id: 'fictional-branch-a', name: 'Live branch A' }],
      records: [liveRecord],
    }
    const optionsPayload = {
      ownerId: admin.id,
      generatedAt: '2026-12-20T09:00:00Z',
      projects: [{ id: 'fictional-project-a', name: 'Live project A', code: 'LIVE-A' }],
      branches: [{ id: 'fictional-branch-a', name: 'Live branch A', areaId: 'fictional-area-a', areaName: 'Live area A' }],
    }
    const detailPayload = {
      ownerId: admin.id,
      generatedAt: '2026-12-20T09:00:00Z',
      canWrite: true,
      record: liveRecord,
      history: [{ id: 'bh-1', action: 'CREATE' as const, actorId: admin.id, actorName: admin.name, at: '2026-12-20T08:00:00Z', reason: 'Seeded.' }],
      options: { projects: optionsPayload.projects, branches: optionsPayload.branches },
    }
    const savedPayload = {
      record: { ...liveRecord, version: 3, status: 'FROZEN' as const },
      history: detailPayload.history,
      replayed: false,
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: livePayload }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: optionsPayload }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: detailPayload }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: savedPayload }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const raw = await client.organization('/budgets', 'GET')
    const rawOpts = await client.organization('/budgets/options', 'GET')
    const rawDetail = await client.organization('/budgets/live-budget-1', 'GET')
    const rawSaved = await client.organization('/budgets/live-budget-1', 'PUT', { idempotencyKey: 'live-bud-key-1' })

    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/budgets')
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/budgets/options')
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/budgets/live-budget-1')
    expect(fetcher.mock.calls[3]?.[0]).toBe('/api/budgets/live-budget-1')

    expect(mapBudgets(raw, pm).records[0]?.availableMinor).toBe(315000)
    expect(mapBudgetOptions(rawOpts, admin).projects).toHaveLength(1)
    expect(mapBudgetDetail(rawDetail, admin, 'live-budget-1').record.availableMinor).toBe(315000)
    expect(mapBudgetSaved(rawSaved, admin, { id: 'live-budget-1', version: 2, code: 'BUD-LIVE-1', status: 'FROZEN' }).record.version).toBe(3)

    expect(() => mapBudgets({ ...livePayload, canWrite: true }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...liveRecord, projectId: 'fictional-project-b' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...liveRecord, currency: 'USD' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, records: [{ ...liveRecord, token: 'secret' }] }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgets({ ...livePayload, totals: { ...livePayload.totals, count: 2 } }, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgetOptions(optionsPayload, pm)).toThrow('INVALID_RESPONSE')
    expect(() => mapBudgetSaved(savedPayload, pm, { id: 'live-budget-1', version: 2, code: 'BUD-LIVE-1' })).toThrow('INVALID_RESPONSE')

    expect(Object.keys(budgetCopy.am).sort()).toEqual(Object.keys(budgetCopy.en).sort())
    expect(JSON.stringify(budgetCopy.am)).not.toContain('።')
  })
})
