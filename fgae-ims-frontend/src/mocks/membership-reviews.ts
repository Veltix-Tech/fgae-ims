import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationBranches,
  organizationMemberships,
  readOrganization,
  writeOrganization,
  type StoredMembership,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import type { MembershipReviewStatus } from '../services/contracts/membership'
import {
  canReadMembershipReviews,
  canReviewMembershipBranch,
  mapMembershipDecided,
  mapMembershipReviewDetail,
  mapMembershipReviews,
  validateMembershipDecision,
  type MembershipReviewItem,
  type MembershipReviewService,
  type MembershipReviewSnapshot,
} from '../services/contracts/membership-reviews'

function resolvePerson(ownerId: string): Identity | undefined {
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    if (resolved.id === ownerId) return resolved
  }
  return undefined
}

function hydrateItem(
  stored: StoredMembership,
  identity: Identity,
  branchMap: Map<string, { id: string; areaId: string; name: string }>,
  areaMap: Map<string, string>,
): MembershipReviewItem | null {
  const branchId = stored.branchId ?? 'fictional-branch-a'
  const branch = branchMap.get(branchId)
  if (!branch || !canReviewMembershipBranch(identity, branch)) return null

  const owner = resolvePerson(stored.ownerId)
  const profile = owner ? readProfile(owner) : null
  const latestFeedback = [...stored.history]
    .reverse()
    .find(h => (h.status === 'RETURNED' || h.status === 'REJECTED') && h.note.trim())
  const lastEntry = stored.history.at(-1)
  const isVolunteer = owner ? owner.grants.some(g => g.role === 'VOLUNTEER') : false

  return {
    id: stored.id,
    ownerId: stored.ownerId,
    ownerName: profile?.name ?? stored.ownerName,
    ownerEmail: owner?.email ?? `${stored.ownerId}@example.test`,
    isVolunteer,
    status: stored.status,
    review: stored.review,
    categoryId: stored.categoryId,
    category: stored.category,
    duesMinor: stored.duesMinor,
    expiresAt: stored.expiresAt,
    renewalEligible: stored.renewalEligible,
    branchId: branch.id,
    branchName: branch.name,
    areaId: branch.areaId,
    areaName: areaMap.get(branch.areaId) ?? branch.areaId,
    contactPhone: stored.contactPhone || profile?.phone || '',
    statement: stored.statement,
    documents: stored.documents,
    latestReviewerNote: latestFeedback?.note ?? '',
    canApply: false,
    canCorrect: false,
    canRenew: false,
    canDecide: stored.review === 'PENDING',
    lastKind: lastEntry?.kind === 'RENEWAL' ? 'RENEWAL' : 'APPLICATION',
    version: stored.version,
    updatedAt: stored.updatedAt,
    history: stored.history,
    payments: stored.payments,
  }
}

function buildSnapshot(identity: Identity, storeOverride?: ReturnType<typeof readOrganization>): MembershipReviewSnapshot {
  const store = storeOverride ?? readOrganization()
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  const branches = organizationBranches(store)
    .map(b => ({ id: b.id, areaId: b.areaId, name: b.name }))
    .filter(b => canReviewMembershipBranch(identity, b))
  const branchMap = new Map(branches.map(b => [b.id, b]))

  const records = organizationMemberships(store)
    .filter(m => m.review !== null)
    .map(m => hydrateItem(m, identity, branchMap, areaMap))
    .filter((item): item is MembershipReviewItem => !!item)
    .sort((a, b) => {
      const pendingDiff = Number(b.review === 'PENDING') - Number(a.review === 'PENDING')
      return pendingDiff || Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.ownerName.localeCompare(b.ownerName)
    })

  return mapMembershipReviews(
    {
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      branches,
      records,
    },
    identity,
  )
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadMembershipReviews(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const membershipReviewService: MembershipReviewService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async detail(id, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const snapshot = buildSnapshot(identity, store)
    const record = snapshot.records.find(r => r.id === id)
    if (!record) {
      const exists = organizationMemberships(store).some(m => m.id === id && m.review !== null)
      throw new AreaError(exists ? 'FORBIDDEN' : 'NOT_FOUND')
    }
    return mapMembershipReviewDetail({ ownerId: identity.id, generatedAt: snapshot.generatedAt, record }, identity, id)
  },

  async decide(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateMembershipDecision(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'review-decide', ...rest })
      const store = readOrganization()
      const receipt = store.membershipReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapMembershipDecided(
          { ...(receipt.result as { record: MembershipReviewItem; snapshot: MembershipReviewSnapshot }), replayed: true },
          identity,
          pre,
        )
      }

      const rawList = organizationMemberships(store)
      const existing = rawList.find(m => m.id === pre.id && m.review !== null)
      if (!existing) throw new AreaError('NOT_FOUND')
      const preSnapshot = buildSnapshot(identity, store)
      const target = preSnapshot.records.find(r => r.id === pre.id)
      if (!target) throw new AreaError('FORBIDDEN')
      if (existing.version !== pre.version) throw new AreaError('CONFLICT')

      const next = validateMembershipDecision(pre, target)
      const reviewStatus: MembershipReviewStatus =
        next.action === 'APPROVE' ? 'APPROVED' : next.action === 'RETURN' ? 'RETURNED' : 'REJECTED'
      const nextStatus = next.action === 'APPROVE' ? 'ACTIVE_MEMBER' : existing.status
      const at = new Date().toISOString()

      const updated: StoredMembership = {
        ...existing,
        status: nextStatus,
        review: reviewStatus,
        version: existing.version + 1,
        updatedAt: at,
        history: [
          ...existing.history,
          {
            id: `membership-decision-${crypto.randomUUID().slice(0, 8)}`,
            kind: target.lastKind,
            status: reviewStatus,
            at,
            actorName: identity.name,
            note: next.reason,
            category: existing.category,
            assistedBy: null,
            assistanceReason: null,
          },
        ],
      }

      const current = await guard(signal)
      if (current.id !== identity.id || !canReviewMembershipBranch(current, { id: target.branchId!, areaId: target.areaId })) {
        throw new AreaError('FORBIDDEN')
      }
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        memberships: rawList.map(m => (m.ownerId === updated.ownerId ? updated : m)),
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === updated.id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        membershipReceipts: {
          ...store.membershipReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapMembershipDecided(result, identity, next)
    })
  },
}
