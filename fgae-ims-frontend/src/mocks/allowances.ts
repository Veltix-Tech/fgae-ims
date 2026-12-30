import type { FinanceAllowanceService } from '../services/contracts/finance-allowances-live'
import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAllowances,
  organizationAreas,
  organizationAttendance,
  organizationAssignments,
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
  allowanceDecisionBlocked,
  allowanceVariant,
  canCreateAllowance,
  canReadAllowanceRecord,
  canReadAllowances,
  canSeeAllowanceAmounts,
  mapAllowanceDetail,
  mapAllowanceOptions,
  mapAllowances,
  mapAllowanceSaved,
  validateAllowanceCreate,
  validateAllowanceDecision,
  validateAllowanceEdit,
  type AllowanceDecisionAction,
  type AllowanceHistoryEntry,
  type AllowanceRecord,
  type AllowanceService,
  type AllowanceState,
} from '../services/contracts/allowances'

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  m.set('fictional-finance-reviewer', 'Demo Finance Reviewer')
  m.set('fictional-outside-volunteer', 'Outside Volunteer')
  m.set('fictional-outside-supervisor', 'Outside Supervisor')
  return m
}

function financeApproveCap(identity: Identity) {
  return isGlobalAdmin(identity) || identity.id === 'fictional-person-6'
}

function allowedActionsFor(identity: Identity, row: StoredAllowance): AllowanceDecisionAction[] {
  const actions: AllowanceDecisionAction[] = []
  const admin = isGlobalAdmin(identity)
  const isPmForProject = identity.grants.some(
    g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === row.projectId,
  )
  const isSupForRow = identity.grants.some(
    g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === row.supervisorId,
  )
  const isFinForRow = identity.grants.some(
    g =>
      g.role === 'FINANCE_OFFICER' &&
      (g.scope.kind === 'global' ||
        (g.scope.kind === 'area' && g.scope.id === row.areaId) ||
        (g.scope.kind === 'branch' && g.scope.id === row.branchId) ||
        (g.scope.kind === 'project' && g.scope.id === row.projectId)),
  )

  if (row.state === 'DRAFT' && (admin || isPmForProject)) actions.push('SUBMIT')
  if (row.state === 'SUBMITTED' && (admin || isSupForRow)) {
    actions.push('VERIFY_EVIDENCE', 'RETURN')
  }
  if (row.state === 'VERIFIED' && (admin || (isFinForRow && financeApproveCap(identity) && row.createdBy !== identity.id))) {
    actions.push('APPROVE')
  }
  if (row.state === 'VERIFIED' && (admin || (isFinForRow && financeApproveCap(identity)))) {
    actions.push('RETURN')
  }
  if ((row.state === 'DRAFT' || row.state === 'SUBMITTED' || row.state === 'RETURNED') && (admin || isPmForProject)) {
    actions.push('CANCEL')
  }
  return [...new Set(actions)]
}

function hydrate(stored: StoredAllowance, identity: Identity, store = readOrganization()): AllowanceRecord {
  const amountsVisible = canSeeAllowanceAmounts(identity)
  const names = userMap()
  const projectMap = new Map(organizationProjects(store).map(p => [p.id, p.name]))
  const branchMap = new Map(organizationBranches(store).map(b => [b.id, b.name]))
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  const budget = stored.budgetId ? organizationBudgets(store).find(b => b.id === stored.budgetId) : undefined
  const attendance = stored.attendanceId ? organizationAttendance(store).find(a => a.id === stored.attendanceId) : undefined

  const isFinOrAdmin =
    isGlobalAdmin(identity) || identity.grants.some(g => g.role === 'FINANCE_OFFICER')
  const selfApprovalBlocked =
    stored.state === 'VERIFIED' && isFinOrAdmin && stored.createdBy === identity.id
  const selfDisburseBlocked =
    stored.state === 'APPROVED' && isFinOrAdmin && stored.approvedBy === identity.id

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
    budgetTitle: budget?.title ?? null,
    budgetCode: budget?.code ?? null,
    budgetAvailableMinor: amountsVisible && budget ? budget.availableMinor : null,
    volunteerId: stored.volunteerId,
    volunteerName: names.get(stored.volunteerId) ?? stored.volunteerId,
    supervisorId: stored.supervisorId,
    supervisorName: names.get(stored.supervisorId) ?? stored.supervisorId,
    attendanceId: attendance?.id ?? stored.attendanceId,
    attendanceLabel: attendance ? `${attendance.date} · ${attendance.evidenceLabel ?? attendance.attendance}` : null,
    attendanceVerification: attendance?.verification ?? null,
    amountMinor: amountsVisible ? stored.amountMinor : null,
    currency: 'ETB',
    state: stored.state,
    createdBy: stored.createdBy,
    createdByName: names.get(stored.createdBy) ?? stored.createdBy,
    verifiedBy: stored.verifiedBy,
    approvedBy: stored.approvedBy,
    notes: stored.notes,
    version: stored.version,
    updatedAt: stored.updatedAt,
    allowedActions: allowedActionsFor(identity, stored),
    selfApprovalBlocked,
    selfDisburseBlocked,
  }
}

function initialHistory(stored: StoredAllowance): AllowanceHistoryEntry[] {
  if (stored.history && stored.history.length) return stored.history
  const names = userMap()
  const entries: AllowanceHistoryEntry[] = [
    {
      id: `${stored.id}-created`,
      action: 'CREATE',
      actorId: stored.createdBy,
      actorName: names.get(stored.createdBy) ?? stored.createdBy,
      at: stored.updatedAt,
      state: stored.state,
      reason: 'Sample seeded allowance record.',
      overrideByAdmin: false,
    },
  ]
  return entries
}

async function guardRead(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAllowances(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardCreate(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canCreateAllowance(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const allowanceService: AllowanceService = {
  async load(signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const records = organizationAllowances(store)
      .filter(a => canReadAllowanceRecord(identity, a))
      .map(a => hydrate(a, identity, store))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))

    const projects = [...new Map(records.map(r => [r.projectId, { id: r.projectId, name: r.projectName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))
    const branches = [...new Map(records.map(r => [r.branchId, { id: r.branchId, name: r.branchName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))

    return mapAllowances(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        variant: allowanceVariant(identity),
        canCreate: canCreateAllowance(identity),
        amountsVisible: canSeeAllowanceAmounts(identity),
        projects,
        branches,
        records,
      },
      identity,
    )
  },

  async options(signal) {
    const identity = await guardCreate(signal)
    const store = readOrganization()
    const admin = isGlobalAdmin(identity)
    const pmProjects = new Set(
      identity.grants.filter(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project').map(g => g.scope.id),
    )
    const projects = organizationProjects(store)
      .filter(p => admin || pmProjects.has(p.id))
      .map(p => ({ id: p.id, name: p.name, code: p.code }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const allowedIds = new Set(projects.map(p => p.id))
    const budgets = organizationBudgets(store)
      .filter(b => allowedIds.has(b.projectId))
      .map(b => ({
        id: b.id,
        code: b.code,
        title: b.title,
        projectId: b.projectId,
        branchId: b.branchId,
        areaId: b.areaId,
        availableMinor: b.availableMinor,
        status: b.status,
      }))
    const names = userMap()
    const allUsers = [...accounts, ...readRegisteredIdentities()].map(u => findAccount(u.email) ?? u)
    const volunteers = [...new Map(
      allUsers
        .filter(u => u.accountState === 'ACTIVE' && u.grants.some(g => g.role === 'VOLUNTEER'))
        .map(u => [u.id, { id: u.id, name: names.get(u.id) ?? u.name }]),
    ).values()]
    const supervisors = [...new Map(
      allUsers
        .filter(u => u.accountState === 'ACTIVE' && u.grants.some(g => g.role === 'FIELD_SUPERVISOR'))
        .map(u => [u.id, { id: u.id, name: names.get(u.id) ?? u.name }]),
    ).values()]
    const assignMap = new Map(organizationAssignments(store).map(a => [a.id, a]))
    const attendances = organizationAttendance(store).map(a => {
      const assign = assignMap.get(a.assignmentId)
      return {
        id: a.id,
        label: `${a.date} · ${a.evidenceLabel ?? a.attendance} (${a.verification})`,
        volunteerId: assign?.volunteerId ?? '',
        supervisorId: assign?.supervisorId ?? a.assignedSupervisorId,
        verification: a.verification,
      }
    })
    return mapAllowanceOptions(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        projects,
        budgets,
        volunteers,
        supervisors,
        attendances,
      },
      identity,
    )
  },

  async detail(id, signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const found = organizationAllowances(store).find(a => a.id === id)
    if (!found) throw new AreaError('NOT_FOUND')
    if (!canReadAllowanceRecord(identity, found)) throw new AreaError('FORBIDDEN')
    return mapAllowanceDetail(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        variant: allowanceVariant(identity),
        amountsVisible: canSeeAllowanceAmounts(identity),
        record: hydrate(found, identity, store),
        history: initialHistory(found),
      },
      identity,
      id,
    )
  },

  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardCreate(signal)
      const next = validateAllowanceCreate(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'allowance-create', ...rest })
      const store = readOrganization()
      const receipt = store.allowanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapAllowanceSaved(
          { ...(receipt.result as { record: AllowanceRecord; history: AllowanceHistoryEntry[] }), replayed: true },
          identity,
          {},
        )
      }

      const project = organizationProjects(store).find(p => p.id === next.projectId)
      const budget = organizationBudgets(store).find(b => b.id === next.budgetId)
      if (!project || !budget || budget.projectId !== project.id) throw new AreaError('VALIDATION')
      if (!isGlobalAdmin(identity) && !identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === project.id)) {
        throw new AreaError('FORBIDDEN')
      }
      if (budget.status !== 'ACTIVE') throw new AreaError('IMPACT_BLOCKED')

      const current = await guardCreate(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const id = `allowance-${crypto.randomUUID().slice(0, 8)}`
      const initialState: AllowanceState = next.submitNow ? 'SUBMITTED' : 'DRAFT'
      const entry: AllowanceHistoryEntry = {
        id: `allow-hist-${crypto.randomUUID().slice(0, 8)}`,
        action: next.submitNow ? 'SUBMIT' : 'CREATE',
        actorId: identity.id,
        actorName: identity.name,
        at,
        state: initialState,
        reason: next.notes || (next.submitNow ? 'Submitted allowance request.' : 'Saved draft allowance request.'),
        overrideByAdmin: false,
      }
      const created: StoredAllowance = {
        id,
        title: next.title,
        projectId: project.id,
        branchId: budget.branchId,
        areaId: budget.areaId,
        budgetId: budget.id,
        volunteerId: next.volunteerId,
        supervisorId: next.supervisorId,
        attendanceId: next.attendanceId || null,
        amountMinor: next.amountMinor,
        state: initialState,
        createdBy: identity.id,
        verifiedBy: null,
        approvedBy: null,
        notes: next.notes,
        version: 1,
        updatedAt: at,
        history: [entry],
      }
      const existing = organizationAllowances(store)
      const nextStore = { ...store, allowances: [...existing, created] }
      const record = hydrate(created, identity, nextStore)
      const result = { record, history: [entry], replayed: false }
      writeOrganization({
        ...nextStore,
        allowanceReceipts: {
          ...store.allowanceReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapAllowanceSaved(result, identity, { id: created.id })
    })
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardCreate(signal)
      const next = validateAllowanceEdit(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'allowance-update', ...rest })
      const store = readOrganization()
      const receipt = store.allowanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapAllowanceSaved(
          { ...(receipt.result as { record: AllowanceRecord; history: AllowanceHistoryEntry[] }), replayed: true },
          identity,
          { id: next.id, version: next.version },
        )
      }

      const list = organizationAllowances(store)
      const target = list.find(a => a.id === next.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!isGlobalAdmin(identity) && !identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === target.projectId)) {
        throw new AreaError('FORBIDDEN')
      }
      if (target.state !== 'DRAFT' && target.state !== 'RETURNED') throw new AreaError('CONFLICT')
      if (target.version !== next.version) throw new AreaError('CONFLICT')

      const project = organizationProjects(store).find(p => p.id === next.projectId)
      const budget = organizationBudgets(store).find(b => b.id === next.budgetId)
      if (!project || !budget || budget.projectId !== project.id) throw new AreaError('VALIDATION')
      if (!isGlobalAdmin(identity) && !identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === project.id)) {
        throw new AreaError('FORBIDDEN')
      }
      if (budget.status !== 'ACTIVE') throw new AreaError('IMPACT_BLOCKED')

      const current = await guardCreate(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const nextState: AllowanceState = next.submitNow ? 'SUBMITTED' : target.state
      const entry: AllowanceHistoryEntry = {
        id: `allow-hist-${crypto.randomUUID().slice(0, 8)}`,
        action: next.submitNow ? 'SUBMIT' : 'UPDATE',
        actorId: identity.id,
        actorName: identity.name,
        at,
        state: nextState,
        reason: next.reason,
        overrideByAdmin: false,
      }
      const updated: StoredAllowance = {
        ...target,
        title: next.title,
        projectId: project.id,
        branchId: budget.branchId,
        areaId: budget.areaId,
        budgetId: budget.id,
        volunteerId: next.volunteerId,
        supervisorId: next.supervisorId,
        attendanceId: next.attendanceId || null,
        amountMinor: next.amountMinor,
        notes: next.notes,
        state: nextState,
        version: target.version + 1,
        updatedAt: at,
        history: [...initialHistory(target), entry],
      }
      const nextStore = {
        ...store,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
      }
      const record = hydrate(updated, identity, nextStore)
      const result = { record, history: updated.history!, replayed: false }
      writeOrganization({
        ...nextStore,
        allowanceReceipts: {
          ...store.allowanceReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapAllowanceSaved(result, identity, { id: updated.id, version: target.version })
    })
  },

  async decide(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardRead(signal)
      const next = validateAllowanceDecision(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'allowance-decide', ...rest })
      const store = readOrganization()
      const receipt = store.allowanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapAllowanceSaved(
          { ...(receipt.result as { record: AllowanceRecord; history: AllowanceHistoryEntry[] }), replayed: true },
          identity,
          { id: next.id, version: next.version },
        )
      }

      const list = organizationAllowances(store)
      const target = list.find(a => a.id === next.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!canReadAllowanceRecord(identity, target)) throw new AreaError('FORBIDDEN')
      if (target.version !== next.version) throw new AreaError('CONFLICT')

      const view = hydrate(target, identity, store)
      const block = allowanceDecisionBlocked({ action: next.action, reason: next.reason }, view, identity)
      if (block === 'forbidden') throw new AreaError('FORBIDDEN')
      if (block) throw new AreaError('VALIDATION')

      let budgets = organizationBudgets(store)
      let overrideByAdmin = false
      let nextState: AllowanceState = target.state
      let verifiedBy = target.verifiedBy
      let approvedBy = target.approvedBy

      if (next.action === 'SUBMIT') nextState = 'SUBMITTED'
      else if (next.action === 'VERIFY_EVIDENCE') {
        nextState = 'VERIFIED'
        verifiedBy = identity.id
        overrideByAdmin = isGlobalAdmin(identity) && target.supervisorId !== identity.id
      } else if (next.action === 'APPROVE') {
        if (target.budgetId) {
          const budget = budgets.find(b => b.id === target.budgetId)
          if (!budget || budget.status !== 'ACTIVE' || budget.availableMinor < target.amountMinor) {
            throw new AreaError('IMPACT_BLOCKED')
          }
          budgets = budgets.map(b =>
            b.id === budget.id
              ? {
                  ...b,
                  committedMinor: b.committedMinor + target.amountMinor,
                  availableMinor: b.availableMinor - target.amountMinor,
                  version: b.version + 1,
                  updatedAt: new Date().toISOString(),
                }
              : b,
          )
        }
        nextState = 'APPROVED'
        approvedBy = identity.id
        overrideByAdmin = isGlobalAdmin(identity) && target.createdBy === identity.id
      } else if (next.action === 'RETURN') {
        nextState = 'RETURNED'
      } else if (next.action === 'CANCEL') {
        nextState = 'CANCELLED'
      }

      const current = await guardRead(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const priorHistory = initialHistory(target)
      const entry: AllowanceHistoryEntry = {
        id: `allow-hist-${crypto.randomUUID().slice(0, 8)}`,
        action: next.action,
        actorId: identity.id,
        actorName: identity.name,
        at,
        state: nextState,
        reason: next.reason,
        overrideByAdmin,
      }
      const updated: StoredAllowance = {
        ...target,
        state: nextState,
        verifiedBy,
        approvedBy,
        version: target.version + 1,
        updatedAt: at,
        history: [...priorHistory, entry],
      }
      const nextStore = {
        ...store,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
        ...(next.action === 'APPROVE' && target.budgetId ? { budgets } : {}),
      }
      const record = hydrate(updated, identity, nextStore)
      const result = { record, history: updated.history!, replayed: false }
      writeOrganization({
        ...nextStore,
        allowanceReceipts: {
          ...store.allowanceReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapAllowanceSaved(result, identity, { id: updated.id, version: target.version })
    })
  },
}

const unsupportedFinanceAllowance = async (): Promise<never> => {
  throw new AreaError('UNAVAILABLE')
}

export const financeAllowanceService: FinanceAllowanceService = {
  queue: unsupportedFinanceAllowance,
  submit: unsupportedFinanceAllowance,
  forward: unsupportedFinanceAllowance,
  supervisorReject: unsupportedFinanceAllowance,
  financeApprove: unsupportedFinanceAllowance,
  financeReject: unsupportedFinanceAllowance,
}
