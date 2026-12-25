import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { payoutService } from '../mocks/payouts'
import { organizationKey } from '../mocks/organization-store'
import { payoutCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canReadPayouts,
  mapPayoutDetail,
  mapPayoutReconciled,
  mapPayouts,
  mapPayoutSaved,
  payoutDisburseBlocked,
  validatePayoutDisburse,
} from '../services/contracts/payouts'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('PAYOUT-01 and PAYOUT-02 disbursement queue, P06 separation and idempotency', () => {
  it('enforces all 10 role permissions and P06 self-disbursement restriction', async () => {
    await expect(payoutService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const expected =
        ready &&
        (acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global') ||
          acc.grants.some(g => g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)))
      expect(canReadPayouts(acc)).toBe(expected)
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'project.manager@example.test',
      'volunteer@example.test',
      'member@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(payoutService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('finance.officer@example.test')
    const snap = await payoutService.load()
    expect(snap.hasDisburseCapability).toBe(true)
    expect(snap.records.every(r => ['APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(r.state))).toBe(true)

    // P06: Finance Officer blocked from disbursing allowance they personally approved
    const selfApproved = await payoutService.detail('synthetic-allowance-own-approval')
    expect(selfApproved.record.selfDisburseBlocked).toBe(true)
    expect(selfApproved.record.canDisburse).toBe(false)
    await expect(payoutService.disburse({
      id: selfApproved.record.id,
      version: selfApproved.record.version,
      channel: 'BANK_TRANSFER',
      reference: 'BNK-SELF-01',
      reason: 'Trying self disbursement.',
      idempotencyKey: 'pay-self-block',
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('prevents duplicate payouts, supports idempotent replay, reconciles PROCESSING, and rolls back on storage errors', async () => {
    await login('finance.officer@example.test')

    // APPROVED payout disburses to PAID
    const ready = await payoutService.detail('synthetic-allowance-2')
    expect(ready.record.canDisburse).toBe(true)
    expect(payoutDisburseBlocked({ channel: 'BANK_TRANSFER', reference: 'a', reason: '' }, ready.record, ready.identity)).toBe('referenceInvalid')

    const input = validatePayoutDisburse({
      id: ready.record.id,
      version: ready.record.version,
      channel: 'MOBILE_MONEY',
      reference: 'MOB-2026-009',
      reason: 'Released to verified recipient.',
      idempotencyKey: 'pay-disburse-key-1',
    })

    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(payoutService.disburse({ ...input, idempotencyKey: 'pay-quota' })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await payoutService.detail('synthetic-allowance-2')).record.state).toBe('APPROVED')

    const paid = await payoutService.disburse(input)
    expect(paid.replayed).toBe(false)
    expect(paid.record.state).toBe('PAID')
    expect(paid.record.canDisburse).toBe(false)

    // Replay returns same result without duplicating attempts
    const replay = await payoutService.disburse(input)
    expect(replay.replayed).toBe(true)
    expect(replay.attempts).toHaveLength(paid.attempts.length)

    // Duplicate payout with new key is blocked
    await expect(payoutService.disburse({ ...input, idempotencyKey: 'pay-dup-key-2' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Reconcile PROCESSING payout -> PAID
    const proc = await payoutService.detail('synthetic-allowance-3')
    expect(proc.record.state).toBe('PROCESSING')
    expect(proc.record.canReconcile).toBe(true)
    expect(proc.record.canDisburse).toBe(false)
    const reconciled = await payoutService.reconcile(proc.record.id)
    expect(reconciled.record.state).toBe('PAID')
  })

  it('validates live AuthClient mappers and checks EN/AM copy parity without Ethiopic full stops', async () => {
    const fin = accounts.find(a => a.email === 'finance.officer@example.test')!
    const base = {
      id: 'live-pay-1',
      title: 'Live payout',
      projectId: 'fictional-project-a',
      projectName: 'Project A',
      branchId: 'fictional-branch-a',
      branchName: 'Branch A',
      areaId: 'fictional-area-a',
      areaName: 'Area A',
      budgetId: 'synthetic-budget-a',
      budgetCode: 'BUD-1',
      budgetTitle: 'Budget 1',
      volunteerId: 'fictional-person-7',
      volunteerName: 'Volunteer',
      approvedBy: 'other-fin',
      approvedByName: 'Other Finance',
      amountMinor: 30000,
      currency: 'ETB' as const,
      state: 'APPROVED' as const,
      version: 1,
      updatedAt: '2026-12-20T08:00:00Z',
      canDisburse: true,
      canReconcile: false,
      selfDisburseBlocked: false,
      activeIdempotencyKey: null,
      lastChannel: null,
      lastReference: null,
    }
    const snap = {
      ownerId: fin.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      hasDisburseCapability: true,
      projects: [],
      branches: [],
      records: [base],
    }
    const attempt = {
      id: 'att-1',
      at: '2026-12-20T09:00:00Z',
      actorId: fin.id,
      actorName: fin.name,
      channel: 'BANK_TRANSFER' as const,
      reference: 'BNK-001',
      status: 'PAID' as const,
      idempotencySuffix: 'key-1234',
      reason: 'Paid.',
      overrideByAdmin: false,
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: snap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { ownerId: fin.id, generatedAt: snap.generatedAt, hasDisburseCapability: true, record: base, attempts: [] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: { ...base, state: 'PAID', canDisburse: false, version: 2 }, attempts: [attempt], replayed: false } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: { ...base, state: 'PAID', canDisburse: false, version: 2 }, attempts: [attempt] } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawList = await client.organization('/payouts', 'GET')
    const rawDet = await client.organization('/payouts/live-pay-1', 'GET')
    const rawDis = await client.organization('/payouts/live-pay-1/disburse', 'POST', { idempotencyKey: 'k1' })
    const rawRec = await client.organization('/payouts/live-pay-1/reconcile', 'POST', { idempotencyKey: 'k2' })
    expect(mapPayouts(rawList, fin).records).toHaveLength(1)
    expect(mapPayoutDetail(rawDet, fin, 'live-pay-1').record.id).toBe('live-pay-1')
    expect(mapPayoutSaved(rawDis, fin, 'live-pay-1').record.state).toBe('PAID')
    expect(mapPayoutReconciled(rawRec, fin, 'live-pay-1').record.state).toBe('PAID')
    // Reject tampered state allowing duplicate disbursement on PAID
    expect(() => mapPayouts({ ...snap, records: [{ ...base, state: 'PAID', canDisburse: true }] }, fin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(payoutCopy.am).sort()).toEqual(Object.keys(payoutCopy.en).sort())
    expect(JSON.stringify(payoutCopy.am)).not.toContain('።')
  })
})
