import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { membershipService } from '../mocks/membership'
import { membershipReviewService } from '../mocks/membership-reviews'
import { organizationKey } from '../mocks/organization-store'
import { membershipReviewCopy } from '../features/finance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canReadMembershipReviews,
  canReviewMembershipBranch,
  mapMembershipDecided,
  mapMembershipReviewDetail,
  mapMembershipReviews,
  membershipDecisionBlocked,
  validateMembershipDecision,
} from '../services/contracts/membership-reviews'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('MEMREVIEW-01 and MEMREVIEW-02 membership reviews', () => {
  it('enforces all 10 role permissions, branch scope isolation, and secret exclusion', async () => {
    await expect(membershipReviewService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const expected =
        ready &&
        (acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global') ||
          acc.grants.some(g => g.role === 'VOLUNTEER_MANAGER' && ['global', 'area', 'branch'].includes(g.scope.kind)))
      expect(canReadMembershipReviews(acc)).toBe(expected)
    }

    const vm = accounts.find(a => a.email === 'volunteer.manager@example.test')!
    expect(canReviewMembershipBranch(vm, { id: 'fictional-branch-a', areaId: 'fictional-area-a' })).toBe(true)
    expect(canReviewMembershipBranch(vm, { id: 'fictional-branch-b', areaId: 'fictional-area-b' })).toBe(false)

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'field.supervisor@example.test',
      'finance.officer@example.test',
      'volunteer@example.test',
      'project.manager@example.test',
      'member@example.test',
      'multi.role@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(membershipReviewService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('volunteer.manager@example.test')
    const snap = await membershipReviewService.load()
    expect(snap.records.length).toBeGreaterThanOrEqual(2)
    expect(snap.records.every(r => r.branchId === 'fictional-branch-a')).toBe(true)
    expect(JSON.stringify(snap)).not.toMatch(/password|salt|digest|token|birthDate|gender/)

    // Non-pending records cannot receive a decision
    const returned = snap.records.find(r => r.id === 'synthetic-membership-7')!
    expect(returned.canDecide).toBe(false)
    expect(membershipDecisionBlocked({ id: returned.id, version: returned.version, action: 'APPROVE', reason: '' }, returned)).toBe('forbidden')
    expect(membershipDecisionBlocked({ id: returned.id, version: returned.version, action: 'APPROVE', reason: '' }, { review: 'RETURNED', canDecide: true })).toBe('notPending')

    await expect(membershipReviewService.detail('nonexistent-review')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('supports MEM-02 apply -> return/reject (reason required, keeps status separate) and approve preserving Volunteer access', async () => {
    // 1. Multi-role applicant resubmits returned synthetic-membership-7 -> PENDING
    await login('multi.role@example.test')
    const ownDetail = await membershipService.detail('synthetic-membership-7')
    const resubmitted = await membershipService.correct({
      id: ownDetail.record.id,
      version: ownDetail.record.version,
      categoryId: 'demo-youth',
      branchId: 'fictional-branch-a',
      contactPhone: '+251911000777',
      statement: 'Updated statement confirming demo youth category.',
      documents: [],
      correctionNote: 'Confirmed category and resubmitted for review.',
      assistanceReason: '',
      acknowledged: true,
      configVersion: ownDetail.config.version,
      idempotencyKey: 'review-test-resubmit-1',
    })
    expect(resubmitted.record.status).toBe('APPLIED')
    expect(resubmitted.record.review).toBe('PENDING')

    // 2. Volunteer Manager inspects queue & rejects/returns validation
    await login('volunteer.manager@example.test')
    const pendingDetail = await membershipReviewService.detail('synthetic-membership-7')
    expect(pendingDetail.record.canDecide).toBe(true)
    expect(pendingDetail.record.isVolunteer).toBe(true)

    expect(membershipDecisionBlocked({
      id: pendingDetail.record.id,
      version: pendingDetail.record.version,
      action: 'RETURN',
      reason: 'no',
    }, pendingDetail.record)).toBe('reasonRequired')

    expect(membershipDecisionBlocked({
      id: pendingDetail.record.id,
      version: pendingDetail.record.version,
      action: 'REJECT',
      reason: '   ',
    }, pendingDetail.record)).toBe('reasonRequired')

    // RETURN keeps status = APPLIED separate from review = RETURNED
    const returnInput = validateMembershipDecision({
      id: pendingDetail.record.id,
      version: pendingDetail.record.version,
      action: 'RETURN',
      reason: 'Please attach a clear copy of your confirmation note.',
      idempotencyKey: 'rev-return-key-1',
    }, pendingDetail.record)
    const returnedRes = await membershipReviewService.decide(returnInput)
    expect(returnedRes.replayed).toBe(false)
    expect(returnedRes.record.status).toBe('APPLIED')
    expect(returnedRes.record.review).toBe('RETURNED')
    expect(returnedRes.record.canDecide).toBe(false)

    // Idempotent replay succeeds; mismatched payload or stale version throws CONFLICT
    const replay = await membershipReviewService.decide(returnInput)
    expect(replay.replayed).toBe(true)
    await expect(membershipReviewService.decide({ ...returnInput, action: 'APPROVE' })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(membershipReviewService.decide({ ...returnInput, idempotencyKey: 'rev-stale-key' })).rejects.toMatchObject({ code: 'CONFLICT' })

    // 3. Super Admin applies -> Volunteer Manager approves -> ACTIVE_MEMBER while Volunteer grants remain intact
    await login('multi.role@example.test')
    const reDetail = await membershipService.detail('synthetic-membership-7')
    const secondSubmit = await membershipService.correct({
      id: reDetail.record.id,
      version: reDetail.record.version,
      categoryId: 'demo-youth',
      branchId: 'fictional-branch-a',
      contactPhone: '+251911000777',
      statement: 'Second update with requested confirmation.',
      documents: [{ id: 'doc-r', label: 'confirm.pdf', uploadedAt: '2026-12-20T09:00:00Z' }],
      correctionNote: 'Attached requested confirmation note for approval.',
      assistanceReason: '',
      acknowledged: true,
      configVersion: reDetail.config.version,
      idempotencyKey: 'review-test-resubmit-2',
    })

    await login('volunteer.manager@example.test')
    const approved = await membershipReviewService.decide({
      id: secondSubmit.record.id,
      version: secondSubmit.record.version,
      action: 'APPROVE',
      reason: 'Details verified against branch roster.',
      idempotencyKey: 'rev-approve-key-1',
    })
    expect(approved.record.status).toBe('ACTIVE_MEMBER')
    expect(approved.record.review).toBe('APPROVED')
    expect(approved.record.isVolunteer).toBe(true)

    // Applicant sees ACTIVE_MEMBER + APPROVED and retains VOLUNTEER role grant
    await login('multi.role@example.test')
    const after = await membershipService.load()
    expect(after.record.status).toBe('ACTIVE_MEMBER')
    expect(after.record.review).toBe('APPROVED')
    expect(after.identity.grants.some(g => g.role === 'VOLUNTEER')).toBe(true)
    expect(after.identity.grants.some(g => g.role === 'MEMBER')).toBe(true)

    // 4. Storage failure rollback check on a PENDING application before rejecting it
    await login('super.admin@example.test')
    const adminOwn = await membershipService.load()
    const applied = await membershipService.apply({
      targetOwnerId: adminOwn.record.ownerId,
      categoryId: 'demo-community',
      branchId: 'fictional-branch-a',
      contactPhone: '+251911444555',
      statement: 'Application used to verify reject workflow separation.',
      documents: [],
      assistanceReason: '',
      acknowledged: true,
      configVersion: adminOwn.config.version,
      idempotencyKey: 'rev-apply-reject-1',
    })
    await login('volunteer.manager@example.test')
    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(membershipReviewService.decide({
        id: applied.record.id,
        version: applied.record.version,
        action: 'REJECT',
        reason: 'Attempt while storage unavailable.',
        idempotencyKey: 'rev-quota-key',
      })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    // Verify record remained PENDING after rolled-back write
    const stillPending = await membershipReviewService.detail(applied.record.id)
    expect(stillPending.record.review).toBe('PENDING')

    // Now REJECT cleanly and confirm status remains APPLIED
    const rejected = await membershipReviewService.decide({
      id: applied.record.id,
      version: applied.record.version,
      action: 'REJECT',
      reason: 'Application does not meet branch demo criteria.',
      idempotencyKey: 'rev-reject-key-1',
    })
    expect(rejected.record.status).toBe('APPLIED')
    expect(rejected.record.review).toBe('REJECTED')
  })

  it('validates live AuthClient mappers and enforces EN/AM copy parity without Ethiopic full stops', async () => {
    const reviewer = accounts.find(a => a.email === 'volunteer.manager@example.test')!
    const baseItem = {
      id: 'live-rev-1',
      ownerId: 'live-owner-1',
      ownerName: 'Live Applicant',
      ownerEmail: 'applicant@example.org',
      isVolunteer: true,
      status: 'APPLIED' as const,
      review: 'PENDING' as const,
      categoryId: 'cat-1',
      category: 'Community',
      duesMinor: 10000,
      expiresAt: null,
      renewalEligible: false,
      branchId: 'fictional-branch-a',
      branchName: 'Demo branch A',
      areaId: 'fictional-area-a',
      areaName: 'Demo area A',
      contactPhone: '+251911000222',
      statement: 'Applying for membership review contract check.',
      documents: [],
      latestReviewerNote: '',
      canApply: false,
      canCorrect: false,
      canRenew: false,
      canDecide: true,
      lastKind: 'APPLICATION' as const,
      version: 1,
      updatedAt: '2026-12-20T08:00:00Z',
      history: [],
      payments: [],
    }
    const snap = {
      ownerId: reviewer.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      branches: [{ id: 'fictional-branch-a', areaId: 'fictional-area-a', name: 'Demo branch A' }],
      records: [baseItem],
    }
    expect(mapMembershipReviews(snap, reviewer).records).toHaveLength(1)
    expect(() => mapMembershipReviews({ ...snap, records: [{ ...baseItem, branchId: 'fictional-branch-b', areaId: 'fictional-area-b' }] }, reviewer)).toThrow('INVALID_RESPONSE')
    expect(() => mapMembershipReviews({ ...snap, records: [{ ...baseItem, password: 'x' }] }, reviewer)).toThrow('INVALID_RESPONSE')
    expect(() => mapMembershipReviews({ ...snap, records: [{ ...baseItem, review: 'APPROVED', canDecide: true }] }, reviewer)).toThrow('INVALID_RESPONSE')

    expect(mapMembershipReviewDetail({ ownerId: reviewer.id, generatedAt: snap.generatedAt, record: baseItem }, reviewer, 'live-rev-1').record.id).toBe('live-rev-1')

    const input = validateMembershipDecision({
      id: 'live-rev-1',
      version: 1,
      action: 'APPROVE',
      reason: 'Verified via live contract.',
      idempotencyKey: 'live-dec-key-1',
    })
    const decidedItem = {
      ...baseItem,
      status: 'ACTIVE_MEMBER' as const,
      review: 'APPROVED' as const,
      canDecide: false,
      version: 2,
      updatedAt: '2026-12-20T10:00:00Z',
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: snap }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { ownerId: reviewer.id, generatedAt: snap.generatedAt, record: baseItem } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: decidedItem, snapshot: { ...snap, records: [decidedItem] }, replayed: false } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawList = await client.organization('/membership/reviews', 'GET')
    const rawDetail = await client.organization('/membership/reviews/live-rev-1', 'GET')
    const rawDecide = await client.organization('/membership/reviews/live-rev-1', 'PATCH', input)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/membership/reviews')
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/membership/reviews/live-rev-1')
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/membership/reviews/live-rev-1')
    expect(mapMembershipReviews(rawList, reviewer).records).toHaveLength(1)
    expect(mapMembershipReviewDetail(rawDetail, reviewer, 'live-rev-1').record.canDecide).toBe(true)
    expect(mapMembershipDecided(rawDecide, reviewer, input).record.status).toBe('ACTIVE_MEMBER')
    expect(() => mapMembershipDecided({ record: { ...decidedItem, status: 'APPLIED' }, snapshot: { ...snap, records: [decidedItem] }, replayed: false }, reviewer, input)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(membershipReviewCopy.am).sort()).toEqual(Object.keys(membershipReviewCopy.en).sort())
    expect(JSON.stringify(membershipReviewCopy.am)).not.toContain('።')
  })
})
