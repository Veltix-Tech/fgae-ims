import { authService } from './auth'
import {
  lockedOrganization,
  organizationAreas,
  organizationBranches,
  organizationBudgets,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredBudget,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  budgetValues,
  canReadBudgetRecord,
  canReadBudgets,
  canWriteBudgets,
  mapBudgetDetail,
  mapBudgetOptions,
  mapBudgets,
  mapBudgetSaved,
  validateBudgetCreate,
  validateBudgetEdit,
  type BudgetHistoryAction,
  type BudgetHistoryEntry,
  type BudgetRecord,
  type BudgetService,
} from '../services/contracts/budgets'

function buildOptions(store = readOrganization()) {
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  const projects = organizationProjects(store)
    .map(p => ({ id: p.id, name: p.name, code: p.code }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const branches = organizationBranches(store)
    .filter(b => b.state === 'ACTIVE')
    .map(b => ({ id: b.id, name: b.name, areaId: b.areaId, areaName: areaMap.get(b.areaId) ?? b.areaId }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { projects, branches }
}

function hydrate(stored: StoredBudget, store = readOrganization()): BudgetRecord {
  const projectMap = new Map(organizationProjects(store).map(p => [p.id, p.name]))
  const branchMap = new Map(organizationBranches(store).map(b => [b.id, b.name]))
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  return {
    id: stored.id,
    code: stored.code,
    title: stored.title,
    projectId: stored.projectId,
    projectName: projectMap.get(stored.projectId) ?? stored.projectId,
    branchId: stored.branchId,
    branchName: branchMap.get(stored.branchId) ?? stored.branchId,
    areaId: stored.areaId,
    areaName: areaMap.get(stored.areaId) ?? stored.areaId,
    allocatedMinor: stored.allocatedMinor,
    committedMinor: stored.committedMinor,
    availableMinor: stored.availableMinor,
    currency: 'ETB',
    status: stored.status,
    fiscalYear: stored.fiscalYear,
    notes: stored.notes,
    version: stored.version,
    updatedAt: stored.updatedAt,
  }
}

function initialHistory(stored: StoredBudget): BudgetHistoryEntry[] {
  if (stored.history && stored.history.length) return stored.history
  return [
    {
      id: `${stored.id}-created`,
      action: 'CREATE',
      actorId: 'fictional-person-0',
      actorName: 'Demo 1',
      at: stored.updatedAt,
      reason: 'Seeded sample budget allocation.',
      after: budgetValues(stored),
    },
  ]
}

async function guardRead(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadBudgets(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardWrite(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canWriteBudgets(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const budgetService: BudgetService = {
  async load(signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const records = organizationBudgets(store)
      .filter(b => canReadBudgetRecord(identity, b))
      .map(b => hydrate(b, store))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))

    const totals = {
      count: records.length,
      allocatedMinor: records.reduce((s, r) => s + r.allocatedMinor, 0),
      committedMinor: records.reduce((s, r) => s + r.committedMinor, 0),
      availableMinor: records.reduce((s, r) => s + r.availableMinor, 0),
    }

    const projects = [...new Map(records.map(r => [r.projectId, { id: r.projectId, name: r.projectName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))
    const branches = [...new Map(records.map(r => [r.branchId, { id: r.branchId, name: r.branchName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))

    return mapBudgets(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        canWrite: canWriteBudgets(identity),
        totals,
        projects,
        branches,
        records,
      },
      identity,
    )
  },

  async options(signal) {
    const identity = await guardWrite(signal)
    const { projects, branches } = buildOptions(readOrganization())
    return mapBudgetOptions(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        projects,
        branches,
      },
      identity,
    )
  },

  async detail(id, signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const found = organizationBudgets(store).find(b => b.id === id)
    if (!found) throw new AreaError('NOT_FOUND')
    if (!canReadBudgetRecord(identity, found)) throw new AreaError('FORBIDDEN')
    const canWrite = canWriteBudgets(identity)
    const record = hydrate(found, store)
    const history = initialHistory(found)
    return mapBudgetDetail(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        canWrite,
        record,
        history,
        ...(canWrite ? { options: buildOptions(store) } : {}),
      },
      identity,
      id,
    )
  },

  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardWrite(signal)
      const next = validateBudgetCreate(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'budget-create', ...rest })
      const store = readOrganization()
      const receipt = store.budgetReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapBudgetSaved(
          { ...(receipt.result as { record: BudgetRecord; history: BudgetHistoryEntry[] }), replayed: true },
          identity,
          { code: next.code, status: 'ACTIVE' },
        )
      }

      const existing = organizationBudgets(store)
      if (existing.some(b => b.code.toUpperCase() === next.code)) {
        throw new AreaError('CONFLICT')
      }
      const project = organizationProjects(store).find(p => p.id === next.projectId)
      const branch = organizationBranches(store).find(b => b.id === next.branchId && b.state === 'ACTIVE')
      if (!project || !branch) throw new AreaError('VALIDATION')

      const current = await guardWrite(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const id = `budget-${crypto.randomUUID().slice(0, 8)}`
      const entry: BudgetHistoryEntry = {
        id: `budget-hist-${crypto.randomUUID().slice(0, 8)}`,
        action: 'CREATE',
        actorId: identity.id,
        actorName: identity.name,
        at,
        reason: next.reason || 'Initial budget allocation.',
        after: {
          code: next.code,
          title: next.title,
          projectId: project.id,
          branchId: branch.id,
          allocatedMinor: next.allocatedMinor,
          status: 'ACTIVE',
          fiscalYear: next.fiscalYear,
          notes: next.notes,
        },
      }
      const created: StoredBudget = {
        id,
        code: next.code,
        title: next.title,
        projectId: project.id,
        branchId: branch.id,
        areaId: branch.areaId,
        allocatedMinor: next.allocatedMinor,
        committedMinor: 0,
        availableMinor: next.allocatedMinor,
        status: 'ACTIVE',
        fiscalYear: next.fiscalYear,
        notes: next.notes,
        version: 1,
        updatedAt: at,
        history: [entry],
      }

      const nextStore = {
        ...store,
        budgets: [...existing, created],
      }
      const record = hydrate(created, nextStore)
      const result = { record, history: [entry], replayed: false }
      writeOrganization({
        ...nextStore,
        budgetReceipts: {
          ...store.budgetReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapBudgetSaved(result, identity, { id: created.id, code: created.code, status: 'ACTIVE' })
    })
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardWrite(signal)
      const next = validateBudgetEdit(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'budget-update', ...rest })
      const store = readOrganization()
      const receipt = store.budgetReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapBudgetSaved(
          { ...(receipt.result as { record: BudgetRecord; history: BudgetHistoryEntry[] }), replayed: true },
          identity,
          { id: next.id, version: next.version, code: next.code, status: next.status },
        )
      }

      const existingList = organizationBudgets(store)
      const target = existingList.find(b => b.id === next.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.version !== next.version) throw new AreaError('CONFLICT')
      if (existingList.some(b => b.id !== target.id && b.code.toUpperCase() === next.code)) {
        throw new AreaError('CONFLICT')
      }
      if (next.allocatedMinor < target.committedMinor) throw new AreaError('VALIDATION')

      const project = organizationProjects(store).find(p => p.id === next.projectId)
      const branch = organizationBranches(store).find(b => b.id === next.branchId)
      if (!project || !branch || (branch.id !== target.branchId && branch.state !== 'ACTIVE')) {
        throw new AreaError('VALIDATION')
      }

      const current = await guardWrite(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const action: BudgetHistoryAction =
        target.status !== next.status
          ? next.status === 'FROZEN'
            ? 'FREEZE'
            : next.status === 'CLOSED'
              ? 'CLOSE'
              : 'REOPEN'
          : 'UPDATE'
      const before = budgetValues(target)
      const after = budgetValues({
        code: next.code,
        title: next.title,
        projectId: project.id,
        branchId: branch.id,
        allocatedMinor: next.allocatedMinor,
        status: next.status,
        fiscalYear: next.fiscalYear,
        notes: next.notes,
      })
      const priorHistory = initialHistory(target)
      const entry: BudgetHistoryEntry = {
        id: `budget-hist-${crypto.randomUUID().slice(0, 8)}`,
        action,
        actorId: identity.id,
        actorName: identity.name,
        at,
        reason: next.reason,
        before,
        after,
      }
      const delta = next.allocatedMinor - target.allocatedMinor
      const updated: StoredBudget = {
        ...target,
        code: next.code,
        title: next.title,
        projectId: project.id,
        branchId: branch.id,
        areaId: branch.areaId,
        allocatedMinor: next.allocatedMinor,
        availableMinor: Math.max(0, target.availableMinor + delta),
        status: next.status,
        fiscalYear: next.fiscalYear,
        notes: next.notes,
        version: target.version + 1,
        updatedAt: at,
        history: [...priorHistory, entry],
      }

      const nextStore = {
        ...store,
        budgets: existingList.map(b => (b.id === updated.id ? updated : b)),
      }
      const record = hydrate(updated, nextStore)
      const history = updated.history!
      const result = { record, history, replayed: false }
      writeOrganization({
        ...nextStore,
        budgetReceipts: {
          ...store.budgetReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapBudgetSaved(result, identity, {
        id: updated.id,
        version: target.version,
        code: updated.code,
        status: updated.status,
      })
    })
  },
}
