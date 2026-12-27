import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAllowances,
  organizationAreas,
  organizationBranches,
  organizationBudgets,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredAllowance,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import {
  canReadPayoutRecord,
  canReadPayouts,
  mapPayoutDetail,
  mapPayoutReconciled,
  mapPayouts,
  mapPayoutSaved,
  payoutDisburseBlocked,
  validatePayoutDisburse,
  type PayoutAttempt,
  type PayoutRecord,
  type PayoutService,
  type PayoutState,
} from '../services/contracts/payouts'

const PAYOUT_STATES = new Set<string>(['APPROVED', 'PROCESSING', 'PAID', 'FAILED'])

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  m.set('fictional-finance-reviewer', 'Demo Finance Reviewer')
  m.set('fictional-outside-volunteer', 'Outside Volunteer')
  return m
}

function hasDisburseCap(identity: Identity) {
  return isGlobalAdmin(identity) || identity.id === 'fictional-person-6'
}

function seedAttempts(stored: StoredAllowance): PayoutAttempt[] {
  if (stored.payoutAttempts && stored.payoutAttempts.length) return stored.payoutAttempts
  if (stored.state === 'PROCESSING' || stored.state === 'PAID' || stored.state === 'FAILED') {
    return [
      {
        id: `${stored.id}-attempt-1`,
        at: stored.updatedAt,
        actorId: 'fictional-finance-reviewer',
        actorName: 'Demo Finance Reviewer',
        channel: 'BANK_TRANSFER',
        reference: `REF-${stored.id.slice(-4).toUpperCase()}`,
        status: stored.state,
        idempotencySuffix: stored.id.slice(-6),
        reason:
          stored.state === 'PROCESSING'
            ? 'Provider confirmation pending. Reconcile status before retrying.'
            : stored.state === 'FAILED'
              ? 'Transfer attempt failed at provider. Safe to retry with the same idempotency key.'
              : 'Sample completed payout.',
        overrideByAdmin: false,
      },
    ]
  }
  return []
}

function hydrate(stored: StoredAllowance, identity: Identity, store = readOrganization()): PayoutRecord {
  const names = userMap()
  const projectMap = new Map(organizationProjects(store).map(p => [p.id, p.name]))
  const branchMap = new Map(organizationBranches(store).map(b => [b.id, b.name]))
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  const budget = stored.budgetId ? organizationBudgets(store).find(b => b.id === stored.budgetId) : undefined
  const attempts = seedAttempts(stored)
  const last = attempts.at(-1)
  const selfDisburseBlocked = stored.approvedBy === identity.id
  const canCap = hasDisburseCap(identity)
  const canDisburse =
    canCap &&
    (stored.state === 'APPROVED' || stored.state === 'FAILED') &&
    (isGlobalAdmin(identity) || !selfDisburseBlocked)
  const canReconcile = canCap && stored.state === 'PROCESSING'

  return {
    id: stored.id,
    title: stored.title,
    projectId: stored.projectId,
    projectName: projectMap.get(stored.projectId) ?? stored.projectId,
    branchId: stored.branchId,
    branchName: branchMap.get(stored.branchId) ?? stored.branchId,
    areaId: stored.areaId,
    areaName: areaMap.get(stored.areaId) ?? stored.areaId,
    budgetId: budget?.id ?? stored.budgetId,
    budgetCode: budget?.code ?? null,
    budgetTitle: budget?.title ?? null,
    volunteerId: stored.volunteerId,
    volunteerName: names.get(stored.volunteerId) ?? stored.volunteerId,
    approvedBy: stored.approvedBy,
    approvedByName: stored.approvedBy ? (names.get(stored.approvedBy) ?? stored.approvedBy) : null,
    amountMinor: stored.amountMinor,
    currency: 'ETB',
    state: stored.state as PayoutState,
    version: stored.version,
    updatedAt: stored.updatedAt,
    canDisburse,
    canReconcile,
    selfDisburseBlocked,
    activeIdempotencyKey: last && last.status !== 'PAID' ? `payout-key-${stored.id}` : null,
    lastChannel: last?.channel ?? null,
    lastReference: last?.reference ?? null,
  }
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPayouts(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const payoutService: PayoutService = {
  async load(signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const records = organizationAllowances(store)
      .filter(a => PAYOUT_STATES.has(a.state) && canReadPayoutRecord(identity, a))
      .map(a => hydrate(a, identity, store))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))

    const projects = [...new Map(records.map(r => [r.projectId, { id: r.projectId, name: r.projectName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))
    const branches = [...new Map(records.map(r => [r.branchId, { id: r.branchId, name: r.branchName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))

    return mapPayouts(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        hasDisburseCapability: hasDisburseCap(identity),
        projects,
        branches,
        records,
      },
      identity,
    )
  },

  async detail(id, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const found = organizationAllowances(store).find(a => a.id === id && PAYOUT_STATES.has(a.state))
    if (!found) throw new AreaError('NOT_FOUND')
    if (!canReadPayoutRecord(identity, found)) throw new AreaError('FORBIDDEN')
    return mapPayoutDetail(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        hasDisburseCapability: hasDisburseCap(identity),
        record: hydrate(found, identity, store),
        attempts: seedAttempts(found),
      },
      identity,
      id,
    )
  },

  async disburse(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validatePayoutDisburse(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'payout-disburse', ...rest })
      const store = readOrganization()
      const receipt = store.payoutReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapPayoutSaved(
          { ...(receipt.result as { record: PayoutRecord; attempts: PayoutAttempt[] }), replayed: true },
          identity,
          next.id,
        )
      }

      const list = organizationAllowances(store)
      const target = list.find(a => a.id === next.id && PAYOUT_STATES.has(a.state))
      if (!target) throw new AreaError('NOT_FOUND')
      if (!canReadPayoutRecord(identity, target)) throw new AreaError('FORBIDDEN')
      if (target.version !== next.version) throw new AreaError('CONFLICT')

      const view = hydrate(target, identity, store)
      const block = payoutDisburseBlocked({ channel: next.channel, reference: next.reference, reason: next.reason }, view, identity)
      if (block === 'forbidden') throw new AreaError('FORBIDDEN')
      if (block === 'notDisbursable') throw new AreaError('CONFLICT')
      if (block) throw new AreaError('VALIDATION')

      const current = await guard(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const overrideByAdmin = isGlobalAdmin(identity) && target.approvedBy === identity.id
      const attempt: PayoutAttempt = {
        id: `payout-att-${crypto.randomUUID().slice(0, 8)}`,
        at,
        actorId: identity.id,
        actorName: identity.name,
        channel: next.channel,
        reference: next.reference,
        status: 'PAID',
        idempotencySuffix: idempotencyKey.slice(-8),
        reason: next.reason || 'Disbursement confirmed.',
        overrideByAdmin,
      }
      const attempts = [...seedAttempts(target), attempt]
      const updated: StoredAllowance = {
        ...target,
        state: 'PAID',
        version: target.version + 1,
        updatedAt: at,
        payoutAttempts: attempts,
      }
      const nextStore = {
        ...store,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
      }
      const record = hydrate(updated, identity, nextStore)
      const result = { record, attempts, replayed: false }
      writeOrganization({
        ...nextStore,
        payoutReceipts: {
          ...store.payoutReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapPayoutSaved(result, identity, updated.id)
    })
  },

  async reconcile(id, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!hasDisburseCap(identity)) throw new AreaError('FORBIDDEN')
      const store = readOrganization()
      const list = organizationAllowances(store)
      const target = list.find(a => a.id === id && PAYOUT_STATES.has(a.state))
      if (!target) throw new AreaError('NOT_FOUND')
      if (!canReadPayoutRecord(identity, target)) throw new AreaError('FORBIDDEN')
      if (target.state !== 'PROCESSING') throw new AreaError('CONFLICT')

      const current = await guard(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const prior = seedAttempts(target)
      const last = prior.at(-1)
      const attempt: PayoutAttempt = {
        id: `payout-att-${crypto.randomUUID().slice(0, 8)}`,
        at,
        actorId: identity.id,
        actorName: identity.name,
        channel: last?.channel ?? 'BANK_TRANSFER',
        reference: last?.reference ?? `REF-${target.id.slice(-4).toUpperCase()}`,
        status: 'PAID',
        idempotencySuffix: last?.idempotencySuffix ?? target.id.slice(-6),
        reason: 'Provider status confirmed as Paid after reconciliation check.',
        overrideByAdmin: false,
      }
      const attempts = [...prior, attempt]
      const updated: StoredAllowance = {
        ...target,
        state: 'PAID',
        version: target.version + 1,
        updatedAt: at,
        payoutAttempts: attempts,
      }
      const nextStore = {
        ...store,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
      }
      writeOrganization(nextStore)
      return mapPayoutReconciled({ record: hydrate(updated, identity, nextStore), attempts }, identity, updated.id)
    })
  },
}
