import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationBranches,
  organizationMemberships,
  readOrganization,
  writeOrganization,
  type StoredMembership,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import type { MembershipRow } from '../services/contracts/portfolio'
import {
  canAssistMembership,
  canCorrectMembershipApplication,
  canReadMembershipOwner,
  canReadOwnMembership,
  canSubmitMembershipApplication,
  canSubmitMembershipRenewal,
  mapMembership,
  mapMembershipApplied,
  mapMembershipCorrected,
  mapMembershipDetail,
  mapMembershipRenewed,
  validateMembershipApply,
  validateMembershipCorrect,
  validateMembershipRenew,
  type MembershipBranchOption,
  type MembershipConfig,
  type MembershipOwnerOption,
  type MembershipRecord,
  type MembershipService,
  type MembershipSnapshot,
} from '../services/contracts/membership'

// Fictional development-only configuration; organizational categories, dues, expiry, and renewal rules await confirmation.
export const demoMembershipConfig: MembershipConfig = {
  version: 'demo-v1',
  provisional: true,
  categories: [
    {
      id: 'demo-community',
      name: 'Demo community membership',
      description: 'Sample annual community membership tier (fictional demo data, not confirmed policy).',
      duesMinor: 15000,
      currency: 'ETB',
      renewalEnabled: false,
      expiryMonths: null,
      requiresDocuments: false,
      active: true,
    },
    {
      id: 'demo-youth',
      name: 'Demo youth membership',
      description: 'Sample youth participation tier (fictional demo data, not confirmed policy).',
      duesMinor: 5000,
      currency: 'ETB',
      renewalEnabled: false,
      expiryMonths: null,
      requiresDocuments: false,
      active: true,
    },
    {
      id: 'demo-associate',
      name: 'Demo associate membership',
      description: 'Sample tier with dues not yet configured to demonstrate unconfigured fee states.',
      duesMinor: null,
      currency: 'ETB',
      renewalEnabled: false,
      expiryMonths: null,
      requiresDocuments: false,
      active: true,
    },
  ],
}

function allUniqueActivePeople(): Identity[] {
  const unique = new Map<string, Identity>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    if (resolved.accountState !== 'ACTIVE' || resolved.mustChangePassword) continue
    if (!unique.has(resolved.id)) unique.set(resolved.id, resolved)
  }
  return [...unique.values()]
}

function isVolunteerIdentity(person: Identity): boolean {
  return person.grants.some(g => g.role === 'VOLUNTEER')
}

function buildRecord(
  person: Identity,
  stored: StoredMembership | undefined,
  branchMap: Map<string, MembershipBranchOption>,
): MembershipRecord {
  const profile = readProfile(person)
  if (!stored) {
    return {
      id: `membership-none-${person.id}`,
      ownerId: person.id,
      ownerName: profile.name,
      ownerEmail: person.email,
      isVolunteer: isVolunteerIdentity(person),
      status: 'NOT_A_MEMBER',
      review: null,
      categoryId: null,
      category: null,
      duesMinor: null,
      expiresAt: null,
      renewalEligible: false,
      branchId: null,
      branchName: null,
      contactPhone: profile.phone,
      statement: '',
      documents: [],
      latestReviewerNote: '',
      canApply: true,
      canCorrect: false,
      canRenew: false,
      version: 1,
      updatedAt: '2026-11-01T08:00:00Z',
      history: [],
      payments: [],
    }
  }

  const latestFeedback = [...stored.history]
    .reverse()
    .find(h => (h.status === 'RETURNED' || h.status === 'REJECTED') && h.note.trim())

  const status = stored.status
  const review = stored.review
  return {
    id: stored.id,
    ownerId: stored.ownerId,
    ownerName: profile.name,
    ownerEmail: person.email,
    isVolunteer: isVolunteerIdentity(person),
    status,
    review,
    categoryId: stored.categoryId,
    category: stored.category,
    duesMinor: stored.duesMinor,
    expiresAt: stored.expiresAt,
    renewalEligible: stored.renewalEligible,
    branchId: stored.branchId,
    branchName: stored.branchId ? (branchMap.get(stored.branchId)?.name ?? stored.branchId) : null,
    contactPhone: stored.contactPhone || profile.phone,
    statement: stored.statement,
    documents: stored.documents,
    latestReviewerNote: latestFeedback?.note ?? '',
    canApply: canSubmitMembershipApplication({ status, review }),
    canCorrect: canCorrectMembershipApplication({ status, review }),
    canRenew: canSubmitMembershipRenewal({ status, review, renewalEligible: stored.renewalEligible }),
    version: stored.version,
    updatedAt: stored.updatedAt,
    history: stored.history,
    payments: stored.payments,
  }
}

function buildSnapshot(
  identity: Identity,
  requestedOwnerId?: string,
  storeOverride?: ReturnType<typeof readOrganization>,
): MembershipSnapshot {
  const store = storeOverride ?? readOrganization()
  const targetOwnerId = requestedOwnerId?.trim() || identity.id
  if (!canReadMembershipOwner(identity, targetOwnerId)) throw new AreaError('FORBIDDEN')

  const people = allUniqueActivePeople()
  const storedList = organizationMemberships(store)
  const storedMap = new Map(storedList.map(m => [m.ownerId, m]))
  const branches: MembershipBranchOption[] = organizationBranches(store).map(b => ({
    id: b.id,
    areaId: b.areaId,
    name: b.name,
    state: b.state,
  }))
  const branchMap = new Map(branches.map(b => [b.id, b]))

  const targetPerson = people.find(p => p.id === targetOwnerId) ?? (targetOwnerId === identity.id ? identity : undefined)
  if (!targetPerson) throw new AreaError('NOT_FOUND')

  const eligiblePeople = canAssistMembership(identity)
    ? people.filter(p =>
        p.id === identity.id ||
        storedMap.has(p.id) ||
        p.grants.some(g => g.role === 'VOLUNTEER' || g.role === 'MEMBER'),
      )
    : [targetPerson]

  const eligibleOwners: MembershipOwnerOption[] = eligiblePeople.map(p => {
    const profile = readProfile(p)
    const m = storedMap.get(p.id)
    return {
      id: p.id,
      name: profile.name,
      email: p.email,
      status: m?.status ?? 'NOT_A_MEMBER',
      review: m?.review ?? null,
      isVolunteer: isVolunteerIdentity(p),
    }
  })

  return mapMembership(
    {
      ownerId: identity.id,
      targetOwnerId: targetPerson.id,
      generatedAt: new Date().toISOString(),
      config: demoMembershipConfig,
      branches,
      eligibleOwners,
      record: buildRecord(targetPerson, storedMap.get(targetPerson.id), branchMap),
    },
    identity,
    requestedOwnerId?.trim() || undefined,
  )
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadOwnMembership(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

export function readMembershipRows(): MembershipRow[] {
  return organizationMemberships().map(m => ({
    id: m.id,
    ownerId: m.ownerId,
    name: m.ownerName,
    status: m.status,
    review: m.review,
    category: m.category,
    duesMinor: m.duesMinor,
    expiresAt: m.expiresAt,
    renewalEligible: m.renewalEligible,
    history: m.history.map(h => ({ id: h.id, status: h.status, at: h.at, note: h.note })),
    payments: m.payments,
  }))
}

export const membershipService: MembershipService = {
  async load(targetOwnerId, signal) {
    const identity = await guard(signal)
    return buildSnapshot(identity, targetOwnerId)
  },

  async detail(id, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const target = organizationMemberships(store).find(m => m.id === id)
    if (!target) {
      if (id.startsWith('membership-none-')) {
        const ownerId = id.slice('membership-none-'.length)
        if (!canReadMembershipOwner(identity, ownerId)) throw new AreaError('FORBIDDEN')
        return mapMembershipDetail(buildSnapshot(identity, ownerId, store), identity, id)
      }
      throw new AreaError('NOT_FOUND')
    }
    if (!canReadMembershipOwner(identity, target.ownerId)) throw new AreaError('FORBIDDEN')
    return mapMembershipDetail(buildSnapshot(identity, target.ownerId, store), identity, id)
  },

  async apply(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateMembershipApply(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'apply', ...rest })
      const store = readOrganization()
      const receipt = store.membershipReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapMembershipApplied(
          { ...(receipt.result as { record: MembershipRecord; snapshot: MembershipSnapshot }), replayed: true },
          identity,
          pre,
        )
      }

      const preSnapshot = buildSnapshot(identity, pre.targetOwnerId, store)
      const next = validateMembershipApply(pre, {
        identity,
        record: preSnapshot.record,
        config: preSnapshot.config,
        branches: preSnapshot.branches,
      })

      const category = preSnapshot.config.categories.find(c => c.id === next.categoryId)!
      const storedList = organizationMemberships(store)
      const existing = storedList.find(m => m.ownerId === next.targetOwnerId)
      const at = new Date().toISOString()
      const assistedBy = next.targetOwnerId !== identity.id ? identity.name : null
      const assistanceReason = next.targetOwnerId !== identity.id ? next.assistanceReason : null

      const nextRecord: StoredMembership = {
        id: existing?.id ?? `synthetic-membership-${crypto.randomUUID().slice(0, 8)}`,
        ownerId: next.targetOwnerId,
        ownerName: preSnapshot.record.ownerName,
        status: 'APPLIED',
        review: 'PENDING',
        categoryId: category.id,
        category: category.name,
        duesMinor: category.duesMinor,
        expiresAt: null,
        renewalEligible: category.renewalEnabled,
        branchId: next.branchId,
        contactPhone: next.contactPhone,
        statement: next.statement,
        documents: next.documents,
        version: (existing?.version ?? 0) + 1,
        updatedAt: at,
        history: [
          ...(existing?.history ?? []),
          {
            id: `membership-app-${crypto.randomUUID().slice(0, 8)}`,
            status: 'PENDING',
            at,
            actorName: preSnapshot.record.ownerName,
            note: next.statement,
            category: category.name,
            assistedBy,
            assistanceReason,
          },
        ],
        payments: existing?.payments ?? [],
      }

      const current = await guard(signal)
      if (current.id !== identity.id || !canReadMembershipOwner(current, next.targetOwnerId)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextMemberships = existing
        ? storedList.map(m => (m.ownerId === nextRecord.ownerId ? nextRecord : m))
        : [...storedList, nextRecord]

      const nextStore = { ...store, memberships: nextMemberships }
      const nextSnapshot = buildSnapshot(identity, next.targetOwnerId, nextStore)
      const result = { record: nextSnapshot.record, snapshot: nextSnapshot, replayed: false }

      writeOrganization({
        ...nextStore,
        membershipReceipts: {
          ...store.membershipReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: nextRecord.id, result },
        },
      })

      return mapMembershipApplied(result, identity, next)
    })
  },

  async correct(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateMembershipCorrect(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'correct', ...rest })
      const store = readOrganization()
      const receipt = store.membershipReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapMembershipCorrected(
          { ...(receipt.result as { record: MembershipRecord; snapshot: MembershipSnapshot }), replayed: true },
          identity,
          pre,
        )
      }

      const storedList = organizationMemberships(store)
      const existing = storedList.find(m => m.id === pre.id)
      if (!existing) throw new AreaError('NOT_FOUND')
      if (!canReadMembershipOwner(identity, existing.ownerId)) throw new AreaError('FORBIDDEN')
      if (existing.version !== pre.version) throw new AreaError('CONFLICT')

      const preSnapshot = buildSnapshot(identity, existing.ownerId, store)
      const next = validateMembershipCorrect(pre, {
        identity,
        record: preSnapshot.record,
        config: preSnapshot.config,
        branches: preSnapshot.branches,
      })

      const category = preSnapshot.config.categories.find(c => c.id === next.categoryId)!
      const at = new Date().toISOString()
      const assistedBy = existing.ownerId !== identity.id ? identity.name : null
      const assistanceReason = existing.ownerId !== identity.id ? next.assistanceReason : null

      const nextRecord: StoredMembership = {
        ...existing,
        status: 'APPLIED',
        review: 'PENDING',
        categoryId: category.id,
        category: category.name,
        duesMinor: category.duesMinor,
        renewalEligible: category.renewalEnabled,
        branchId: next.branchId,
        contactPhone: next.contactPhone,
        statement: next.statement,
        documents: next.documents,
        version: existing.version + 1,
        updatedAt: at,
        history: [
          ...existing.history,
          {
            id: `membership-resub-${crypto.randomUUID().slice(0, 8)}`,
            kind: 'APPLICATION',
            status: 'PENDING',
            at,
            actorName: preSnapshot.record.ownerName,
            note: next.correctionNote,
            category: category.name,
            assistedBy,
            assistanceReason,
          },
        ],
      }

      const current = await guard(signal)
      if (current.id !== identity.id || !canReadMembershipOwner(current, existing.ownerId)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        memberships: storedList.map(m => (m.ownerId === nextRecord.ownerId ? nextRecord : m)),
      }
      const nextSnapshot = buildSnapshot(identity, nextRecord.ownerId, nextStore)
      const result = { record: nextSnapshot.record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        membershipReceipts: {
          ...store.membershipReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: nextRecord.id, result },
        },
      })
      return mapMembershipCorrected(result, identity, next)
    })
  },

  async renew(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateMembershipRenew(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'renew', ...rest })
      const store = readOrganization()
      const receipt = store.membershipReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapMembershipRenewed(
          { ...(receipt.result as { record: MembershipRecord; snapshot: MembershipSnapshot }), replayed: true },
          identity,
          pre,
        )
      }

      const preSnapshot = buildSnapshot(identity, pre.targetOwnerId, store)
      const storedList = organizationMemberships(store)
      const existing = storedList.find(m => m.ownerId === pre.targetOwnerId)
      if (!existing || existing.version !== pre.version) throw new AreaError('CONFLICT')

      const next = validateMembershipRenew(pre, {
        identity,
        record: preSnapshot.record,
        config: preSnapshot.config,
        branches: preSnapshot.branches,
      })

      const category = preSnapshot.config.categories.find(c => c.id === next.categoryId)!
      const at = new Date().toISOString()
      const assistedBy = next.targetOwnerId !== identity.id ? identity.name : null
      const assistanceReason = next.targetOwnerId !== identity.id ? next.assistanceReason : null

      const nextRecord: StoredMembership = {
        ...existing,
        status: 'ACTIVE_MEMBER',
        review: 'PENDING',
        categoryId: category.id,
        category: category.name,
        duesMinor: category.duesMinor,
        branchId: next.branchId,
        contactPhone: next.contactPhone,
        statement: next.statement,
        documents: next.documents,
        version: existing.version + 1,
        updatedAt: at,
        history: [
          ...existing.history,
          {
            id: `membership-renew-${crypto.randomUUID().slice(0, 8)}`,
            kind: 'RENEWAL',
            status: 'PENDING',
            at,
            actorName: preSnapshot.record.ownerName,
            note: next.statement,
            category: category.name,
            assistedBy,
            assistanceReason,
          },
        ],
      }

      const current = await guard(signal)
      if (current.id !== identity.id || !canReadMembershipOwner(current, next.targetOwnerId)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        memberships: storedList.map(m => (m.ownerId === nextRecord.ownerId ? nextRecord : m)),
      }
      const nextSnapshot = buildSnapshot(identity, nextRecord.ownerId, nextStore)
      const result = { record: nextSnapshot.record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        membershipReceipts: {
          ...store.membershipReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: nextRecord.id, result },
        },
      })
      return mapMembershipRenewed(result, identity, next)
    })
  },
}
