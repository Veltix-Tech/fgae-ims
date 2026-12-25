import { authService } from './auth'
import { findAccount, readProfile } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationBranches,
  organizationPersonnel,
  readOrganization,
  writeOrganization,
  type StoredPersonnel,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import type { HrBranch, PersonnelSummary } from '../services/contracts/hr-overview'
import {
  canEditPersonnelBranch,
  canReadPersonnel,
  canReadPersonnelBranch,
  mapPersonnel,
  mapPersonnelDetail,
  mapPersonnelUpdated,
  validatePersonnelEdit,
  type PersonnelBranchOption,
  type PersonnelHistoryEntry,
  type PersonnelRecord,
  type PersonnelService,
  type PersonnelSnapshot,
} from '../services/contracts/personnel'

// Fictional personnel records are separate from authentication grants and applications.
export const personnelBranches: HrBranch[] = [
  { id: 'fictional-branch-a', areaId: 'fictional-area-a', name: 'Demo branch A' },
  { id: 'fictional-branch-b', areaId: 'fictional-area-b', name: 'Demo branch B' },
]

function hydrateRecord(
  item: StoredPersonnel,
  identity: Identity,
  branchMap: Map<string, PersonnelBranchOption>,
  areaNameMap: Map<string, string>,
): PersonnelRecord | null {
  const branch = branchMap.get(item.branchId)
  if (!branch || !canReadPersonnelBranch(identity, branch)) return null

  const linkedIdentity = item.accountEmail ? findAccount(item.accountEmail) : undefined
  const profile = linkedIdentity ? readProfile(linkedIdentity) : null
  const displayName = profile?.name ?? item.name
  const effectivePhone = item.contactPhone.trim() || profile?.phone.trim() || ''
  const needsContact = item.needsContactSeed && !effectivePhone
  const needsJob = !item.jobTitle.trim()

  return {
    id: item.id,
    name: displayName,
    jobTitle: item.jobTitle,
    department: item.department,
    contactPhone: item.contactPhone,
    emergencyContact: item.emergencyContact,
    branchId: item.branchId,
    branchName: branch.name,
    areaId: branch.areaId,
    areaName: areaNameMap.get(branch.areaId) ?? branch.areaName,
    employment: item.employment,
    account: linkedIdentity
      ? (linkedIdentity.accountState === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED')
      : item.account,
    linkedAccount: Boolean(linkedIdentity),
    linkedUserId: linkedIdentity?.id ?? null,
    loginEmail: linkedIdentity?.email ?? null,
    notes: item.notes,
    documents: item.documents,
    needsContact,
    needsJob,
    canEdit: canEditPersonnelBranch(identity, branch),
    version: item.version,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    history: item.history,
  }
}

function buildSnapshot(identity: Identity, storeOverride?: ReturnType<typeof readOrganization>): PersonnelSnapshot {
  const store = storeOverride ?? readOrganization()
  const areas = organizationAreas(store)
  const areaNameMap = new Map(areas.map(a => [a.id, a.name]))
  const allBranches: PersonnelBranchOption[] = organizationBranches(store).map(b => ({
    id: b.id,
    areaId: b.areaId,
    name: b.name,
    areaName: areaNameMap.get(b.areaId) ?? b.areaId,
    state: b.state,
  }))
  const visibleBranches = allBranches.filter(b => canReadPersonnelBranch(identity, b))
  const branchMap = new Map(visibleBranches.map(b => [b.id, b]))

  const records = organizationPersonnel(store)
    .map(item => hydrateRecord(item, identity, branchMap, areaNameMap))
    .filter((r): r is PersonnelRecord => !!r)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.name.localeCompare(b.name))

  return mapPersonnel({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    branches: visibleBranches,
    records,
  }, identity)
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPersonnel(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

export function readPersonnelSummaries(): PersonnelSummary[] {
  return organizationPersonnel().map(item => {
    const linked = item.accountEmail ? findAccount(item.accountEmail) : undefined
    const profile = linked ? readProfile(linked) : null
    const phonePresent = Boolean(item.contactPhone.trim() || profile?.phone.trim())
    return {
      id: item.id,
      name: profile?.name ?? item.name,
      branchId: item.branchId,
      jobTitle: item.jobTitle,
      updatedAt: item.updatedAt,
      employment: item.employment,
      account: linked ? (linked.accountState === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED') : item.account,
      needsContact: item.needsContactSeed && !phonePresent,
      needsJob: !item.jobTitle.trim(),
    }
  })
}

export const readPersonnelBranches = (): HrBranch[] =>
  organizationBranches().map(({ id, areaId, name }) => ({ id, areaId, name }))

export const personnelService: PersonnelService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async detail(id, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const snapshot = buildSnapshot(identity, store)
    const record = snapshot.records.find(r => r.id === id)
    if (!record) {
      const exists = organizationPersonnel(store).some(p => p.id === id)
      throw new AreaError(exists ? 'FORBIDDEN' : 'NOT_FOUND')
    }
    return mapPersonnelDetail({
      ownerId: identity.id,
      generatedAt: snapshot.generatedAt,
      branches: snapshot.branches,
      record,
    }, identity, id)
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validatePersonnelEdit(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'update', ...rest })
      const store = readOrganization()
      const receipt = store.personnelReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapPersonnelUpdated(
          { ...(receipt.result as { record: PersonnelRecord; snapshot: PersonnelSnapshot }), replayed: true },
          identity,
          pre,
        )
      }

      const preSnapshot = buildSnapshot(identity, store)
      const rawList = organizationPersonnel(store)
      const rawTarget = rawList.find(p => p.id === pre.id)
      const target = preSnapshot.records.find(r => r.id === pre.id)
      if (!rawTarget) throw new AreaError('NOT_FOUND')
      if (!target) throw new AreaError('FORBIDDEN')
      if (rawTarget.version !== pre.version) throw new AreaError('CONFLICT')

      const next = validatePersonnelEdit(pre, { identity, old: target, branches: preSnapshot.branches })
      const at = new Date().toISOString()
      const action: PersonnelHistoryEntry['action'] =
        next.branchId !== target.branchId
          ? 'TRANSFER'
          : target.employment !== 'ENDED' && next.employment === 'ENDED'
            ? 'END_EMPLOYMENT'
            : target.employment === 'ENDED' && next.employment === 'ACTIVE'
              ? 'REACTIVATE'
              : 'UPDATE'

      const snapshotBefore = {
        name: target.name,
        jobTitle: target.jobTitle,
        department: target.department,
        contactPhone: target.contactPhone,
        emergencyContact: target.emergencyContact,
        branchId: target.branchId,
        employment: target.employment,
        notes: target.notes,
        documentCount: target.documents.length,
      }
      const snapshotAfter = {
        name: target.linkedAccount ? target.name : next.name,
        jobTitle: next.jobTitle,
        department: next.department,
        contactPhone: next.contactPhone,
        emergencyContact: next.emergencyContact,
        branchId: next.branchId,
        employment: next.employment,
        notes: next.notes,
        documentCount: next.documents.length,
      }

      const updated: StoredPersonnel = {
        ...rawTarget,
        name: target.linkedAccount ? rawTarget.name : next.name,
        jobTitle: next.jobTitle,
        department: next.department,
        contactPhone: next.contactPhone,
        emergencyContact: next.emergencyContact,
        branchId: next.branchId,
        employment: next.employment,
        notes: next.notes,
        documents: next.documents,
        version: rawTarget.version + 1,
        updatedAt: at,
        history: [
          ...rawTarget.history,
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            action,
            reason: next.reason,
            before: snapshotBefore,
            after: snapshotAfter,
          },
        ],
      }

      const current = await guard(signal)
      const nextBranch = preSnapshot.branches.find(b => b.id === next.branchId)!
      if (current.id !== identity.id || !canEditPersonnelBranch(current, nextBranch)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        personnel: rawList.map(p => p.id === updated.id ? updated : p),
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === updated.id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        personnelReceipts: {
          ...store.personnelReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapPersonnelUpdated(result, identity, next)
    })
  },
}
