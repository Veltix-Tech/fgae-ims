import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { membershipService } from '../mocks/membership'
import { portfolioService } from '../mocks/portfolio'
import { organizationKey } from '../mocks/organization-store'
import { membershipCopy } from '../features/membership/copy'
import { personnelCopy } from '../features/personnel/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canAssistMembership,
  canReadOwnMembership,
  mapMembership,
  mapMembershipApplied,
  membershipApplyBlocked,
  validateMembershipApply,
} from '../services/contracts/membership'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('MEM-01 and MEM-02 membership overview and application', () => {
  it('enforces all 10 role permissions, owner isolation and secret exclusion', async () => {
    await expect(membershipService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const expected =
        ready &&
        (acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global') ||
          acc.grants.some(g => (g.role === 'VOLUNTEER' || g.role === 'MEMBER') && g.scope.kind === 'self' && g.scope.id === acc.id))
      expect(canReadOwnMembership(acc)).toBe(expected)
      expect(canAssistMembership(acc)).toBe(ready && acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global'))
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'finance.officer@example.test',
      'project.manager@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(membershipService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Member sees only own ACTIVE_MEMBER record with payments and cannot inspect another person
    await login('member@example.test')
    const memberSnap = await membershipService.load()
    expect(memberSnap.record.ownerId).toBe('fictional-person-9')
    expect(memberSnap.record.status).toBe('ACTIVE_MEMBER')
    expect(memberSnap.record.review).toBe('APPROVED')
    expect(memberSnap.record.payments).toHaveLength(2)
    expect(memberSnap.record.canApply).toBe(false)
    expect(memberSnap.eligibleOwners).toHaveLength(1)
    expect(JSON.stringify(memberSnap)).not.toMatch(/password|salt|digest|token|birthDate|gender/)
    await expect(membershipService.load('fictional-person-7')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Multi-role volunteer/member sees APPLIED + RETURNED separately with retained volunteer access flag
    await login('multi.role@example.test')
    const volSnap = await membershipService.load()
    expect(volSnap.record.ownerId).toBe('fictional-person-7')
    expect(volSnap.record.isVolunteer).toBe(true)
    expect(volSnap.record.status).toBe('APPLIED')
    expect(volSnap.record.review).toBe('RETURNED')
    expect(volSnap.record.latestReviewerNote).toContain('confirm the membership category')
    expect(volSnap.record.canApply).toBe(false)
  })

  it('validates application rules, persists idempotently, preserves volunteer grants and syncs Member overview', async () => {
    await login('super.admin@example.test')
    const initial = await membershipService.load()
    expect(initial.record.status).toBe('NOT_A_MEMBER')
    expect(initial.record.canApply).toBe(true)
    expect(initial.config.provisional).toBe(true)
    expect(initial.config.categories.some(cat => cat.duesMinor === null)).toBe(true)

    const ctx = {
      identity: initial.identity,
      record: initial.record,
      config: initial.config,
      branches: initial.branches,
    }
    expect(membershipApplyBlocked({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'missing-cat',
      branchId: 'fictional-branch-a',
      contactPhone: '',
      statement: 'Valid statement for community participation.',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: initial.config.version,
    }, ctx)).toBe('invalidCategory')

    expect(membershipApplyBlocked({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'demo-community',
      branchId: 'fictional-branch-a',
      contactPhone: 'bad!',
      statement: 'Valid statement for community participation.',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: initial.config.version,
    }, ctx)).toBe('invalidPhone')

    expect(membershipApplyBlocked({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'demo-community',
      branchId: 'fictional-branch-a',
      contactPhone: '',
      statement: 'Short',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: initial.config.version,
    }, ctx)).toBe('statementRequired')

    expect(membershipApplyBlocked({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'demo-community',
      branchId: 'fictional-branch-a',
      contactPhone: '',
      statement: 'Valid statement for community participation.',
      documents: [],
      assistanceReason: '',
      acknowledged: false,
      configVersion: initial.config.version,
    }, ctx)).toBe('acknowledgementRequired')

    expect(membershipApplyBlocked({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'demo-community',
      branchId: 'fictional-branch-a',
      contactPhone: '',
      statement: 'Valid statement for community participation.',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: 'stale-v0',
    }, ctx)).toBe('configChanged')

    const input = validateMembershipApply({
      targetOwnerId: initial.record.ownerId,
      categoryId: 'demo-associate',
      branchId: 'fictional-branch-a',
      contactPhone: '+251911223344',
      statement: 'Applying for sample associate membership tier.',
      documents: [{ id: 'doc-1', label: 'id-copy.pdf', uploadedAt: '2026-12-19T10:00:00Z' }],
      assistanceReason: '',
      acknowledged: true,
      configVersion: initial.config.version,
      idempotencyKey: 'mem-apply-key-1',
    }, ctx)

    const saved = await membershipService.apply(input)
    expect(saved.replayed).toBe(false)
    expect(saved.record.status).toBe('APPLIED')
    expect(saved.record.review).toBe('PENDING')
    expect(saved.record.duesMinor).toBeNull()
    expect(saved.record.canApply).toBe(false)
    expect(saved.record.documents).toHaveLength(1)

    // Idempotent replay succeeds without duplicating history
    const replay = await membershipService.apply(input)
    expect(replay.replayed).toBe(true)
    expect(replay.record.history).toHaveLength(1)

    // Same key with mismatched payload throws CONFLICT
    await expect(membershipService.apply({ ...input, statement: 'Different text payload.' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Duplicate application on already APPLIED/PENDING fails with CONFLICT
    await expect(membershipService.apply({ ...input, idempotencyKey: 'mem-apply-key-2' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Syncs live into Super Admin's Member portfolio overview (2 seeded + 1 new = 3)
    const portfolio = await portfolioService.load('member')
    expect(portfolio.overview.memberships).toHaveLength(3)

    // Storage failure rolls back cleanly
    const origSetItem = Storage.prototype.setItem
    localStorage.removeItem(organizationKey)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(membershipService.apply({ ...input, idempotencyKey: 'mem-quota-key' })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
  })

  it('validates live AuthClient mappers and enforces EN/AM copy parity without Ethiopic full stops', async () => {
    const actor = accounts.find(a => a.email === 'volunteer@example.test')!
    const other = accounts.find(a => a.email === 'member@example.test')!
    const config = {
      version: 'live-v1',
      provisional: true,
      categories: [{
        id: 'cat-1',
        name: 'Community',
        description: 'Community tier',
        duesMinor: 10000,
        currency: 'ETB' as const,
        renewalEnabled: false,
        expiryMonths: null,
        requiresDocuments: false,
        active: true,
      }],
    }
    const branches = [{ id: 'b-1', areaId: 'a-1', name: 'Branch 1', state: 'ACTIVE' as const }]
    const baseRecord = {
      id: 'm-1',
      ownerId: actor.id,
      ownerName: actor.name,
      ownerEmail: actor.email,
      isVolunteer: true,
      status: 'NOT_A_MEMBER' as const,
      review: null,
      categoryId: null,
      category: null,
      duesMinor: null,
      expiresAt: null,
      renewalEligible: false,
      branchId: null,
      branchName: null,
      contactPhone: '',
      statement: '',
      documents: [],
      latestReviewerNote: '',
      canApply: true,
      version: 1,
      updatedAt: '2026-12-19T08:00:00Z',
      history: [],
      payments: [],
    }
    const snap = {
      ownerId: actor.id,
      targetOwnerId: actor.id,
      generatedAt: '2026-12-19T09:00:00Z',
      config,
      branches,
      eligibleOwners: [{ id: actor.id, name: actor.name, email: actor.email, status: 'NOT_A_MEMBER' as const, review: null, isVolunteer: true }],
      record: baseRecord,
    }
    expect(mapMembership(snap, actor).record.ownerId).toBe(actor.id)
    expect(() => mapMembership({ ...snap, targetOwnerId: other.id, record: { ...baseRecord, ownerId: other.id } }, actor)).toThrow('INVALID_RESPONSE')
    expect(() => mapMembership({ ...snap, record: { ...baseRecord, password: 'x' } }, actor)).toThrow('INVALID_RESPONSE')

    const appliedInput = validateMembershipApply({
      targetOwnerId: actor.id,
      categoryId: 'cat-1',
      branchId: 'b-1',
      contactPhone: '+251911000111',
      statement: 'Applying via live adapter contract test.',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: 'live-v1',
      idempotencyKey: 'live-key-1',
    })
    const appliedRecord = {
      ...baseRecord,
      status: 'APPLIED' as const,
      review: 'PENDING' as const,
      categoryId: 'cat-1',
      category: 'Community',
      duesMinor: 10000,
      branchId: 'b-1',
      branchName: 'Branch 1',
      canApply: false,
      version: 2,
      updatedAt: '2026-12-19T10:00:00Z',
      history: [{ id: 'h-1', status: 'PENDING' as const, at: '2026-12-19T10:00:00Z', actorName: actor.name, note: appliedInput.statement, category: 'Community', assistedBy: null, assistanceReason: null }],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: appliedRecord, snapshot: { ...snap, record: appliedRecord }, replayed: false } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const raw = await client.organization('/membership/applications', 'POST', appliedInput)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/membership/applications')
    expect(mapMembershipApplied(raw, actor, appliedInput).record.status).toBe('APPLIED')

    // EN/AM copy parity & zero Ethiopic full stops
    expect(Object.keys(membershipCopy.am).sort()).toEqual(Object.keys(membershipCopy.en).sort())
    expect(JSON.stringify(membershipCopy.am)).not.toContain('።')
    expect(Object.keys(personnelCopy.am).sort()).toEqual(Object.keys(personnelCopy.en).sort())
    expect(JSON.stringify(personnelCopy.am)).not.toContain('።')
  })
})
