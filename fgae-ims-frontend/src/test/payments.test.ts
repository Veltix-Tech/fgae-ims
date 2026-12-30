import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { paymentService } from '../mocks/payments'
import { organizationKey } from '../mocks/organization-store'
import { paymentCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canInitiatePayment,
  canReadPayments,
  mapPaymentDetail,
  mapPaymentInitiated,
  mapPayments,
  mapPaymentSummary,
  mapPaymentVerified,
  validatePaymentCreate,
} from '../services/contracts/payments'
import { mapVolunteerPaymentHistory } from '../services/contracts/volunteer-module'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('PAY-01, PAY-02, PAY-03 payments, fee initiation, and receipts', () => {
  it('enforces all 10 role permissions and payer ownership', async () => {
    await expect(paymentService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(paymentService.summary()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(paymentService.detail('synthetic-collection-0')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      const isFin = acc.grants.some(g => g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind))
      const isSelf = acc.grants.some(g => (g.role === 'VOLUNTEER' || g.role === 'MEMBER') && g.scope.kind === 'self' && g.scope.id === acc.id)
      expect(canReadPayments(acc)).toBe(ready && (isAdmin || isFin || isSelf))
      expect(canInitiatePayment(acc)).toBe(ready && (isAdmin || isSelf))
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'project.manager@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(paymentService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(paymentService.summary()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('finance.officer@example.test')
    const finSnap = await paymentService.load()
    expect(finSnap.variant).toBe('finance')
    expect(finSnap.canInitiate).toBe(false)
    expect(finSnap.records).toHaveLength(5)
    await expect(paymentService.summary()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(paymentService.initiate({
      feeCode: 'DEMO-MEM-ANNUAL',
      channel: 'MOBILE_MONEY',
      acknowledged: true,
      idempotencyKey: 'fin-denied-key',
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('volunteer@example.test')
    const volSnap = await paymentService.load()
    expect(volSnap.variant).toBe('own')
    expect(volSnap.canInitiate).toBe(true)
    expect(volSnap.records).toHaveLength(4)
    expect(volSnap.records.every(r => r.payerId === 'fictional-person-7')).toBe(true)
    await expect(paymentService.detail('synthetic-member-pay-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('member@example.test')
    const memSnap = await paymentService.load()
    expect(memSnap.variant).toBe('own')
    expect(memSnap.canInitiate).toBe(true)
    expect(memSnap.records).toHaveLength(1)
    expect(memSnap.records[0]!.receiptNumber).toBe('RCT-DEMO-009')
    await expect(paymentService.detail('synthetic-collection-0')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(paymentService.verify('synthetic-collection-0')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('super.admin@example.test')
    const adminSnap = await paymentService.load()
    expect(adminSnap.variant).toBe('global')
    expect(adminSnap.canInitiate).toBe(true)
    expect(adminSnap.records).toHaveLength(5)
  })

  it('creates PENDING only, replays idempotently, verifies receipt strictly, and rolls back on storage errors', async () => {
    await login('member@example.test')

    expect(() => validatePaymentCreate({
      feeCode: '',
      channel: 'MOBILE_MONEY',
      acknowledged: true,
      idempotencyKey: 'k1',
    })).toThrow('VALIDATION')
    expect(() => validatePaymentCreate({
      feeCode: 'DEMO-MEM-YOUTH',
      channel: 'MOBILE_MONEY',
      acknowledged: false,
      idempotencyKey: 'k1',
    })).toThrow('VALIDATION')

    const input = validatePaymentCreate({
      feeCode: 'DEMO-MEM-YOUTH',
      channel: 'BANK_TRANSFER',
      acknowledged: true,
      idempotencyKey: 'mem-init-key-1',
    })

    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(paymentService.initiate({ ...input, idempotencyKey: 'mem-quota' })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await paymentService.load()).records).toHaveLength(1)

    const created = await paymentService.initiate(input)
    expect(created.replayed).toBe(false)
    expect(created.record.state).toBe('PENDING')
    expect(created.record.receiptNumber).toBeNull()
    expect(created.record.confirmedAt).toBeNull()
    expect(created.record.amountMinor).toBe(5000)

    const replay = await paymentService.initiate(input)
    expect(replay.replayed).toBe(true)
    expect(replay.record.id).toBe(created.record.id)
    expect((await paymentService.load()).records).toHaveLength(2)

    await expect(paymentService.initiate({ ...input, channel: 'MOBILE_MONEY' })).rejects.toMatchObject({ code: 'CONFLICT' })

    const verified = await paymentService.verify(created.record.id)
    expect(verified.record.state).toBe('SUCCESSFUL')
    expect(verified.record.receiptNumber).toMatch(/^RCT-/)
    expect(verified.record.confirmedAt).toBeTruthy()
    expect(verified.record.canVerify).toBe(false)

    const verifiedAgain = await paymentService.verify(created.record.id)
    expect(verifiedAgain.record.receiptNumber).toBe(verified.record.receiptNumber)
  })

  it('validates live AuthClient mappers strictly and checks EN/AM copy parity without Ethiopic full stops', async () => {
    const member = accounts.find(a => a.email === 'member@example.test')!
    const pending = {
      id: 'live-pay-1',
      title: 'Live annual fee',
      feeCode: 'LIVE-MEM-1',
      payerId: member.id,
      payerName: member.name,
      projectId: 'live-proj',
      projectName: 'Live Project',
      branchId: 'fictional-branch-a',
      branchName: 'Branch A',
      areaId: 'fictional-area-a',
      areaName: 'Area A',
      amountMinor: 15000,
      currency: 'ETB' as const,
      state: 'PENDING' as const,
      channel: 'MOBILE_MONEY' as const,
      providerRef: 'PROV-LIVE-1',
      receiptNumber: null,
      confirmedAt: null,
      version: 1,
      updatedAt: '2026-12-20T08:00:00Z',
      canVerify: true,
    }
    const confirmed = {
      ...pending,
      state: 'SUCCESSFUL' as const,
      receiptNumber: 'RCT-LIVE-001',
      confirmedAt: '2026-12-20T08:05:00Z',
      version: 2,
      canVerify: false,
    }
    const snap = {
      ownerId: member.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      variant: 'own' as const,
      canInitiate: true,
      totals: { count: 1, confirmedMinor: 0, pendingMinor: 15000 },
      branches: [{ id: 'fictional-branch-a', name: 'Branch A' }],
      records: [pending],
    }
    const summary = {
      ownerId: member.id,
      generatedAt: '2026-12-20T09:00:00Z',
      provisional: true as const,
      branchId: 'fictional-branch-a',
      branchName: 'Branch A',
      fees: [{ code: 'LIVE-MEM-1', title: 'Live fee', description: 'Annual', amountMinor: 15000, currency: 'ETB' as const, provisional: true as const }],
      channels: ['MOBILE_MONEY' as const, 'BANK_TRANSFER' as const],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: snap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: summary }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { ownerId: member.id, generatedAt: snap.generatedAt, variant: 'own', record: pending } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: pending, replayed: false } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: confirmed } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawList = await client.organization('/payments', 'GET')
    const rawSum = await client.organization('/payments/summary', 'GET')
    const rawDet = await client.organization('/payments/live-pay-1', 'GET')
    const rawInit = await client.organization('/payments', 'POST', { idempotencyKey: 'k1' })
    const rawVer = await client.organization('/payments/live-pay-1/verify', 'POST', { idempotencyKey: 'k2' })
    expect(mapPayments(rawList, member).records).toHaveLength(1)
    expect(mapPaymentSummary(rawSum, member).fees).toHaveLength(1)
    expect(mapPaymentDetail(rawDet, member, 'live-pay-1').record.id).toBe('live-pay-1')
    expect(mapPaymentInitiated(rawInit, member).record.state).toBe('PENDING')
    expect(mapPaymentVerified(rawVer, member, 'live-pay-1').record.receiptNumber).toBe('RCT-LIVE-001')

    // Reject instant SUCCESSFUL on initiation
    expect(() => mapPaymentInitiated({ record: confirmed, replayed: false }, member)).toThrow('INVALID_RESPONSE')
    // Reject receipt on PENDING
    expect(() => mapPaymentDetail({ ownerId: member.id, generatedAt: snap.generatedAt, variant: 'own', record: { ...pending, receiptNumber: 'FAKE-1' } }, member, 'live-pay-1')).toThrow('INVALID_RESPONSE')
    // Reject missing receipt on SUCCESSFUL
    expect(() => mapPaymentVerified({ record: { ...confirmed, receiptNumber: null } }, member, 'live-pay-1')).toThrow('INVALID_RESPONSE')
    // Reject missing confirmedAt on SUCCESSFUL
    expect(() => mapPaymentVerified({ record: { ...confirmed, confirmedAt: null } }, member, 'live-pay-1')).toThrow('INVALID_RESPONSE')

    expect(Object.keys(paymentCopy.am).sort()).toEqual(Object.keys(paymentCopy.en).sort())
    expect(JSON.stringify(paymentCopy.am)).not.toContain('።')
  })
})

describe('volunteer-owned payment history', () => {
  it('maps safe history with initiatedAt and rejects sensitive fields', () => {
    const page = {
      items: [{
        id: '550e8400-e29b-41d4-a716-446655440002',
        applicationId: '550e8400-e29b-41d4-a716-446655440000',
        amount: 75,
        currency: 'ETB',
        status: 'PENDING' as const,
        paymentReference: 'FGAE-payment-reference',
        providerOrderReference: 'provider-order-reference',
        transactionReference: null,
        initiatedAt: '2026-01-01T00:00:01.000Z',
        expiresAt: '2099-01-02T00:00:00.000Z',
        verifiedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:01.000Z',
      }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }

    expect(mapVolunteerPaymentHistory(page).items[0]?.initiatedAt).toBe('2026-01-01T00:00:01.000Z')
    expect(() => mapVolunteerPaymentHistory({
      ...page,
      items: [{ ...page.items[0], accessToken: 'secret' }],
    })).toThrow('INVALID_RESPONSE')
  })
})
