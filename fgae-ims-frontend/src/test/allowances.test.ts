import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { allowanceService } from '../mocks/allowances'
import { budgetService } from '../mocks/budgets'
import { organizationKey } from '../mocks/organization-store'
import { allowanceCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  allowanceCreateBlocked,
  allowanceDecisionBlocked,
  canCreateAllowance,
  canEditAllowanceRecord,
  canReadAllowances,
  canSeeAllowanceAmounts,
  mapAllowanceDetail,
  mapAllowanceOptions,
  mapAllowances,
  mapAllowanceSaved,
  validateAllowanceCreate,
  validateAllowanceDecision,
  validateAllowanceEdit,
} from '../services/contracts/allowances'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('ALLOW-01..03 volunteer allowances, evidence verification and P06 approvals', () => {
  it('enforces all 10 role permissions, supervisor amount redaction, own isolation, and P06 self-approval block', async () => {
    await expect(allowanceService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = ready && acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      const expectedRead =
        ready &&
        (isAdmin ||
          acc.grants.some(
            g =>
              (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project') ||
              (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision') ||
              (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)) ||
              (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === acc.id),
          ))
      expect(canReadAllowances(acc)).toBe(expectedRead)
      expect(canCreateAllowance(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project')),
      )
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'member@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(allowanceService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Field Supervisor sees supervision scope with amounts redacted (null)
    await login('field.supervisor@example.test')
    const sup = await allowanceService.load()
    expect(sup.variant).toBe('evidence')
    expect(sup.amountsVisible).toBe(false)
    expect(sup.canCreate).toBe(false)
    expect(sup.records.every(r => r.amountMinor === null && r.budgetAvailableMinor === null)).toBe(true)
    expect(sup.records.some(r => r.id === 'synthetic-allowance-outside')).toBe(false)
    await expect(allowanceService.detail('synthetic-allowance-outside')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Volunteer sees only own records (read-only)
    await login('volunteer@example.test')
    const vol = await allowanceService.load()
    expect(vol.variant).toBe('own')
    expect(vol.amountsVisible).toBe(true)
    expect(vol.canCreate).toBe(false)
    expect(vol.records.every(r => r.volunteerId === 'fictional-person-7' && r.allowedActions.length === 0)).toBe(true)
    await expect(allowanceService.options()).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Finance Officer blocked from self-approving synthetic-allowance-own-request (P06)
    await login('finance.officer@example.test')
    const selfReq = await allowanceService.detail('synthetic-allowance-own-request')
    expect(selfReq.record.selfApprovalBlocked).toBe(true)
    expect(selfReq.record.allowedActions).not.toContain('APPROVE')
    expect(selfReq.record.allowedActions).toContain('RETURN')
    const selfApp = await allowanceService.detail('synthetic-allowance-own-approval')
    expect(selfApp.record.selfDisburseBlocked).toBe(true)
  })

  it('completes J06 draft -> submit -> verify evidence -> approve committing budget atomically, plus validation/conflict/replay/rollback', async () => {
    await login('project.manager@example.test')
    const opts = await allowanceService.options()
    expect(opts.projects.every(p => p.id === 'fictional-project-a')).toBe(true)
    expect(opts.budgets.some(b => b.id === 'synthetic-budget-a')).toBe(true)

    expect(allowanceCreateBlocked({ title: 'ab', projectId: 'fictional-project-a', budgetId: 'synthetic-budget-a', volunteerId: 'fictional-person-7', supervisorId: 'fictional-person-5', amountMinor: 20000, notes: '' })).toBe('invalidTitle')
    expect(allowanceCreateBlocked({ title: 'Valid title', projectId: 'fictional-project-a', budgetId: 'synthetic-budget-a', volunteerId: 'fictional-person-7', supervisorId: 'fictional-person-5', amountMinor: 0, notes: '' })).toBe('invalidAmount')

    // 1. Project Manager drafts an allowance
    const createInput = validateAllowanceCreate({
      title: 'Outreach transport allowance',
      projectId: 'fictional-project-a',
      budgetId: 'synthetic-budget-a',
      volunteerId: 'fictional-person-7',
      supervisorId: 'fictional-person-5',
      attendanceId: 'attendance-2',
      amountMinor: 50000,
      notes: 'Round-trip transport for orientation follow-up.',
      submitNow: false,
      idempotencyKey: 'allow-create-1',
    })
    const drafted = await allowanceService.create(createInput)
    expect(drafted.replayed).toBe(false)
    expect(drafted.record.state).toBe('DRAFT')
    expect((await allowanceService.create(createInput)).replayed).toBe(true)
    await expect(allowanceService.create({ ...createInput, title: 'Different payload' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // 2. Project Manager submits DRAFT -> SUBMITTED
    const submitted = await allowanceService.decide({
      id: drafted.record.id,
      version: drafted.record.version,
      action: 'SUBMIT',
      reason: 'Ready for supervisor verification.',
      idempotencyKey: 'allow-submit-1',
    })
    expect(submitted.record.state).toBe('SUBMITTED')

    // 3. Field Supervisor verifies evidence (amounts hidden) -> VERIFIED
    await login('field.supervisor@example.test')
    const supView = await allowanceService.detail(submitted.record.id)
    expect(supView.record.amountMinor).toBeNull()
    expect(allowanceDecisionBlocked({ action: 'RETURN', reason: 'no' }, supView.record, supView.identity)).toBe('reasonRequired')
    const verified = await allowanceService.decide({
      id: submitted.record.id,
      version: submitted.record.version,
      action: 'VERIFY_EVIDENCE',
      reason: 'Confirmed against orientation register.',
      idempotencyKey: 'allow-verify-1',
    })
    expect(verified.record.state).toBe('VERIFIED')

    // 4. Finance Officer approves -> APPROVED, committing 500.00 ETB from synthetic-budget-a (2500 -> 2000 available)
    await login('finance.officer@example.test')
    const beforeBudget = await budgetService.detail('synthetic-budget-a')
    expect(beforeBudget.record.availableMinor).toBe(250000)

    const approveInput = validateAllowanceDecision({
      id: verified.record.id,
      version: verified.record.version,
      action: 'APPROVE',
      reason: 'Verified evidence and budget availability.',
      idempotencyKey: 'allow-approve-1',
    })
    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(allowanceService.decide({ ...approveInput, idempotencyKey: 'allow-quota' })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }

    const approved = await allowanceService.decide(approveInput)
    expect(approved.replayed).toBe(false)
    expect(approved.record.state).toBe('APPROVED')
    expect((await allowanceService.decide(approveInput)).replayed).toBe(true)
    await expect(allowanceService.decide({ ...approveInput, idempotencyKey: 'allow-stale' })).rejects.toMatchObject({ code: 'CONFLICT' })

    const afterBudget = await budgetService.detail('synthetic-budget-a')
    expect(afterBudget.record.committedMinor).toBe(200000)
    expect(afterBudget.record.availableMinor).toBe(200000)

    // 5. Exceeding budget availability throws IMPACT_BLOCKED
    await login('project.manager@example.test')
    const huge = await allowanceService.create({
      ...createInput,
      title: 'Oversized allowance check',
      amountMinor: 900000,
      submitNow: true,
      idempotencyKey: 'allow-huge-1',
    })
    await login('field.supervisor@example.test')
    const hugeVerified = await allowanceService.decide({
      id: huge.record.id,
      version: huge.record.version,
      action: 'VERIFY_EVIDENCE',
      reason: 'Evidence present.',
      idempotencyKey: 'allow-huge-ver',
    })
    await login('finance.officer@example.test')
    await expect(allowanceService.decide({
      id: hugeVerified.record.id,
      version: hugeVerified.record.version,
      action: 'APPROVE',
      reason: 'Trying to exceed available budget.',
      idempotencyKey: 'allow-huge-app',
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
  })

  it('validates live AuthClient mappers, supervisor redaction enforcement, and EN/AM copy parity', async () => {
    const sup = accounts.find(a => a.email === 'field.supervisor@example.test')!
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    expect(canSeeAllowanceAmounts(sup)).toBe(false)
    expect(canSeeAllowanceAmounts(admin)).toBe(true)

    const baseRow = {
      id: 'live-allow-1',
      title: 'Live allowance',
      projectId: 'fictional-project-a',
      projectName: 'Project A',
      branchId: 'fictional-branch-a',
      branchName: 'Branch A',
      areaId: 'fictional-area-a',
      areaName: 'Area A',
      budgetId: 'live-bud-1',
      budgetTitle: 'Live budget',
      budgetCode: 'BUD-1',
      budgetAvailableMinor: null,
      volunteerId: 'fictional-person-7',
      volunteerName: 'Volunteer',
      supervisorId: sup.id,
      supervisorName: sup.name,
      attendanceId: 'att-1',
      attendanceLabel: '2026-12-20 · Present',
      attendanceVerification: 'VERIFIED' as const,
      amountMinor: null,
      currency: 'ETB' as const,
      state: 'SUBMITTED' as const,
      createdBy: 'fictional-person-8',
      createdByName: 'PM',
      verifiedBy: null,
      approvedBy: null,
      notes: '',
      version: 1,
      updatedAt: '2026-12-20T08:00:00Z',
      allowedActions: ['VERIFY_EVIDENCE' as const, 'RETURN' as const],
      selfApprovalBlocked: false,
      selfDisburseBlocked: false,
    }
    const snap = {
      ownerId: sup.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      variant: 'evidence' as const,
      canCreate: false,
      amountsVisible: false,
      projects: [],
      branches: [],
      records: [baseRow],
    }
    const opts = {
      ownerId: admin.id,
      generatedAt: '2026-12-20T09:00:00Z',
      projects: [],
      budgets: [],
      volunteers: [],
      supervisors: [],
      attendances: [],
    }
    const hist = [{ id: 'h-1', action: 'CREATE' as const, actorId: admin.id, actorName: admin.name, at: '2026-12-20T08:00:00Z', state: 'SUBMITTED' as const, reason: '', overrideByAdmin: false }]
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: snap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: opts }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { ownerId: sup.id, generatedAt: snap.generatedAt, variant: 'evidence', amountsVisible: false, record: baseRow, history: hist } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: { ...baseRow, state: 'VERIFIED', version: 2 }, history: hist, replayed: false } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawList = await client.organization('/allowances', 'GET')
    const rawOpts = await client.organization('/allowances/options', 'GET')
    const rawDet = await client.organization('/allowances/live-allow-1', 'GET')
    const rawDec = await client.organization('/allowances/live-allow-1/decision', 'PATCH', { idempotencyKey: 'k1' })

    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/allowances')
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/allowances/options')
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/allowances/live-allow-1')
    expect(fetcher.mock.calls[3]?.[0]).toBe('/api/allowances/live-allow-1/decision')

    expect(mapAllowances(rawList, sup).records).toHaveLength(1)
    expect(mapAllowanceOptions(rawOpts, admin).ownerId).toBe(admin.id)
    expect(mapAllowanceDetail(rawDet, sup, 'live-allow-1').record.amountMinor).toBeNull()
    expect(mapAllowanceSaved(rawDec, sup, { id: 'live-allow-1', version: 1 }).record.state).toBe('VERIFIED')

    // Reject unredacted amount sent to Field Supervisor
    expect(() => mapAllowances({ ...snap, records: [{ ...baseRow, amountMinor: 10000 }] }, sup)).toThrow('INVALID_RESPONSE')
    expect(() => mapAllowances({ ...snap, amountsVisible: true }, sup)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(allowanceCopy.am).sort()).toEqual(Object.keys(allowanceCopy.en).sort())
    expect(JSON.stringify(allowanceCopy.am)).not.toContain('።')
  })

  it('supports ALLOW-04 editing DRAFT/RETURNED requests with reason, state guard, replay, and live PUT contract', async () => {
    await login('project.manager@example.test')
    const returned = await allowanceService.detail('synthetic-allowance-6')
    expect(returned.record.state).toBe('RETURNED')
    expect(canEditAllowanceRecord(returned.identity, returned.record)).toBe(true)

    const approved = await allowanceService.detail('synthetic-allowance-2')
    expect(canEditAllowanceRecord(approved.identity, approved.record)).toBe(false)
    await expect(allowanceService.update({
      id: approved.record.id,
      version: approved.record.version,
      title: 'Cannot edit approved',
      projectId: approved.record.projectId,
      budgetId: approved.record.budgetId!,
      volunteerId: approved.record.volunteerId,
      supervisorId: approved.record.supervisorId,
      attendanceId: '',
      amountMinor: 30000,
      notes: '',
      submitNow: false,
      reason: 'Attempting illegal edit on approved record.',
      idempotencyKey: 'allow-edit-blocked',
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    const editInput = validateAllowanceEdit({
      id: returned.record.id,
      version: returned.record.version,
      title: 'Community outreach allowance 7 revised',
      projectId: returned.record.projectId,
      budgetId: returned.record.budgetId!,
      volunteerId: returned.record.volunteerId,
      supervisorId: returned.record.supervisorId,
      attendanceId: 'attendance-1',
      amountMinor: 75000,
      notes: 'Clarified transport receipts.',
      submitNow: true,
      reason: 'Corrected amount and resubmitted after reviewer note.',
      idempotencyKey: 'allow-edit-ok-1',
    })
    const saved = await allowanceService.update(editInput)
    expect(saved.replayed).toBe(false)
    expect(saved.record.version).toBe(2)
    expect(saved.record.state).toBe('SUBMITTED')
    expect(saved.record.amountMinor).toBe(75000)
    expect((await allowanceService.update(editInput)).replayed).toBe(true)
    await expect(allowanceService.update({ ...editInput, idempotencyKey: 'allow-edit-stale' })).rejects.toMatchObject({ code: 'CONFLICT' })

    await login('finance.officer@example.test')
    await expect(allowanceService.update({ ...editInput, idempotencyKey: 'allow-edit-denied' })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const pm = accounts.find(a => a.email === 'project.manager@example.test')!
    const liveRow = { ...saved.record, version: 3 }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: liveRow, history: saved.history, replayed: false } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawPut = await client.organization(`/allowances/${liveRow.id}`, 'PUT', { idempotencyKey: 'put-1' })
    expect(fetcher.mock.calls[0]?.[0]).toBe(`/api/allowances/${liveRow.id}`)
    expect(mapAllowanceSaved(rawPut, pm, { id: liveRow.id, version: 2 }).record.version).toBe(3)
  })
})
