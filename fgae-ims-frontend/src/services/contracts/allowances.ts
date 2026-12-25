import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const allowanceStates = [
  'DRAFT',
  'SUBMITTED',
  'VERIFIED',
  'APPROVED',
  'PROCESSING',
  'PAID',
  'FAILED',
  'RETURNED',
  'CANCELLED',
] as const
export type AllowanceState = typeof allowanceStates[number]

export const allowanceDecisionActions = ['SUBMIT', 'VERIFY_EVIDENCE', 'APPROVE', 'RETURN', 'CANCEL'] as const
export type AllowanceDecisionAction = typeof allowanceDecisionActions[number]
export type AllowanceHistoryAction = 'CREATE' | 'UPDATE' | AllowanceDecisionAction
export type AllowanceViewVariant = 'global' | 'project' | 'finance' | 'evidence' | 'own'

export function canCreateAllowance(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project'))
  )
}

export function canReadAllowances(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project') ||
          (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision') ||
          (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)) ||
          (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === identity.id),
      ))
  )
}

export function allowanceVariant(identity: Identity): AllowanceViewVariant {
  if (isGlobalAdmin(identity)) return 'global'
  if (identity.grants.some(g => g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind))) return 'finance'
  if (identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project')) return 'project'
  if (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision')) return 'evidence'
  return 'own'
}

export function canSeeAllowanceAmounts(identity: Identity): boolean {
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project') ||
        (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)) ||
        (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === identity.id),
    )
  )
}

export function canReadAllowanceRecord(
  identity: Identity,
  row: { projectId: string; branchId: string; areaId: string; volunteerId: string; supervisorId: string },
): boolean {
  if (!canReadAllowances(identity)) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === row.projectId) ||
        (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === row.supervisorId) ||
        (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === identity.id && row.volunteerId === identity.id) ||
        (g.role === 'FINANCE_OFFICER' &&
          (g.scope.kind === 'global' ||
            (g.scope.kind === 'area' && g.scope.id === row.areaId) ||
            (g.scope.kind === 'branch' && g.scope.id === row.branchId) ||
            (g.scope.kind === 'project' && g.scope.id === row.projectId))),
    )
  )
}

export interface AllowanceHistoryEntry {
  id: string
  action: AllowanceHistoryAction
  actorId: string
  actorName: string
  at: string
  state: AllowanceState
  reason: string
  overrideByAdmin: boolean
}

export interface AllowanceRecord {
  id: string
  title: string
  projectId: string
  projectName: string
  branchId: string
  branchName: string
  areaId: string
  areaName: string
  budgetId: string | null
  budgetTitle: string | null
  budgetCode: string | null
  budgetAvailableMinor: number | null
  volunteerId: string
  volunteerName: string
  supervisorId: string
  supervisorName: string
  attendanceId: string | null
  attendanceLabel: string | null
  attendanceVerification: 'PENDING' | 'VERIFIED' | 'REJECTED' | null
  amountMinor: number | null
  currency: 'ETB'
  state: AllowanceState
  createdBy: string
  createdByName: string
  verifiedBy: string | null
  approvedBy: string | null
  notes: string
  version: number
  updatedAt: string
  allowedActions: AllowanceDecisionAction[]
  selfApprovalBlocked: boolean
  selfDisburseBlocked: boolean
}

export interface AllowanceSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  variant: AllowanceViewVariant
  canCreate: boolean
  amountsVisible: boolean
  projects: { id: string; name: string }[]
  branches: { id: string; name: string }[]
  records: AllowanceRecord[]
}

export interface AllowanceOptions {
  identity: Identity
  ownerId: string
  generatedAt: string
  projects: { id: string; name: string; code: string }[]
  budgets: { id: string; code: string; title: string; projectId: string; branchId: string; areaId: string; availableMinor: number; status: 'ACTIVE' | 'FROZEN' | 'CLOSED' }[]
  volunteers: { id: string; name: string }[]
  supervisors: { id: string; name: string }[]
  attendances: { id: string; label: string; volunteerId: string; supervisorId: string | null; verification: 'PENDING' | 'VERIFIED' | 'REJECTED' }[]
}

export interface AllowanceDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  variant: AllowanceViewVariant
  amountsVisible: boolean
  record: AllowanceRecord
  history: AllowanceHistoryEntry[]
}

export interface AllowanceCreateInput {
  title: string
  projectId: string
  budgetId: string
  volunteerId: string
  supervisorId: string
  attendanceId: string
  amountMinor: number
  notes: string
  submitNow: boolean
  idempotencyKey: string
}

export interface AllowanceDecisionInput {
  id: string
  version: number
  action: AllowanceDecisionAction
  reason: string
  idempotencyKey: string
}

export type AllowanceValidationBlock =
  | 'invalidTitle'
  | 'projectRequired'
  | 'budgetRequired'
  | 'volunteerRequired'
  | 'supervisorRequired'
  | 'invalidAmount'
  | 'notesTooLong'
  | 'reasonRequired'
  | 'forbidden'
  | null

export interface AllowanceEditInput extends Omit<AllowanceCreateInput, 'idempotencyKey'> {
  id: string
  version: number
  reason: string
  idempotencyKey: string
}

export interface AllowanceService {
  load(signal?: AbortSignal): Promise<AllowanceSnapshot>
  options(signal?: AbortSignal): Promise<AllowanceOptions>
  detail(id: string, signal?: AbortSignal): Promise<AllowanceDetail>
  create(
    input: AllowanceCreateInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: AllowanceRecord; history: AllowanceHistoryEntry[]; replayed: boolean }>
  update(
    input: AllowanceEditInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: AllowanceRecord; history: AllowanceHistoryEntry[]; replayed: boolean }>
  decide(
    input: AllowanceDecisionInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: AllowanceRecord; history: AllowanceHistoryEntry[]; replayed: boolean }>
}

const MAX_ETB_MINOR = 99_999_999_999
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= MAX_ETB_MINOR
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStates = new Set<AllowanceState>(allowanceStates)
const validActions = new Set<AllowanceHistoryAction>(['CREATE', 'UPDATE', ...allowanceDecisionActions])

export function allowanceCreateBlocked(input: {
  title: string
  projectId: string
  budgetId: string
  volunteerId: string
  supervisorId: string
  amountMinor: number | null
  notes: string
}): AllowanceValidationBlock {
  const title = input.title.trim()
  if (title.length < 3 || title.length > 120) return 'invalidTitle'
  if (!input.projectId.trim()) return 'projectRequired'
  if (!input.budgetId.trim()) return 'budgetRequired'
  if (!input.volunteerId.trim()) return 'volunteerRequired'
  if (!input.supervisorId.trim()) return 'supervisorRequired'
  if (input.amountMinor === null || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.amountMinor > MAX_ETB_MINOR) {
    return 'invalidAmount'
  }
  if (input.notes.trim().length > 500) return 'notesTooLong'
  return null
}

export function allowanceDecisionBlocked(
  input: { action: AllowanceDecisionAction; reason: string },
  record: Pick<AllowanceRecord, 'allowedActions' | 'createdBy'>,
  identity: Identity,
): AllowanceValidationBlock {
  if (!record.allowedActions.includes(input.action)) return 'forbidden'
  const reason = input.reason.trim()
  const adminOverrideApprove = input.action === 'APPROVE' && isGlobalAdmin(identity) && record.createdBy === identity.id
  const needsReason = input.action === 'RETURN' || input.action === 'CANCEL' || adminOverrideApprove
  if (needsReason && (reason.length < 5 || reason.length > 500)) return 'reasonRequired'
  if (reason.length > 500) return 'reasonRequired'
  return null
}

export function validateAllowanceCreate(input: AllowanceCreateInput): AllowanceCreateInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: AllowanceCreateInput = {
    title: input.title.trim(),
    projectId: input.projectId.trim(),
    budgetId: input.budgetId.trim(),
    volunteerId: input.volunteerId.trim(),
    supervisorId: input.supervisorId.trim(),
    attendanceId: input.attendanceId.trim(),
    amountMinor: input.amountMinor,
    notes: input.notes.trim(),
    submitNow: Boolean(input.submitNow),
    idempotencyKey: input.idempotencyKey,
  }
  if (allowanceCreateBlocked(n) || !text(n.idempotencyKey) || n.idempotencyKey.length > 100) {
    throw new AreaError('VALIDATION')
  }
  return n
}

export function validateAllowanceEdit(input: AllowanceEditInput): AllowanceEditInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: AllowanceEditInput = {
    id: input.id.trim(),
    version: input.version,
    title: input.title.trim(),
    projectId: input.projectId.trim(),
    budgetId: input.budgetId.trim(),
    volunteerId: input.volunteerId.trim(),
    supervisorId: input.supervisorId.trim(),
    attendanceId: input.attendanceId.trim(),
    amountMinor: input.amountMinor,
    notes: input.notes.trim(),
    submitNow: Boolean(input.submitNow),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !text(n.id) ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    allowanceCreateBlocked(n) ||
    n.reason.length < 5 || n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) {
    throw new AreaError('VALIDATION')
  }
  return n
}

export function validateAllowanceDecision(input: AllowanceDecisionInput): AllowanceDecisionInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: AllowanceDecisionInput = {
    id: input.id.trim(),
    version: input.version,
    action: input.action,
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !text(n.id) ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !allowanceDecisionActions.includes(n.action) ||
    n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) {
    throw new AreaError('VALIDATION')
  }
  return n
}

function validRecord(r: AllowanceRecord, identity: Identity, amountsVisible: boolean): boolean {
  if (
    !r || hasSecretKey(r) ||
    !text(r.id) || !text(r.title) ||
    !text(r.projectId) || !text(r.projectName) ||
    !text(r.branchId) || !text(r.branchName) ||
    !text(r.areaId) || !text(r.areaName) ||
    !text(r.volunteerId) || !text(r.volunteerName) ||
    !text(r.supervisorId) || !text(r.supervisorName) ||
    !text(r.createdBy) || !text(r.createdByName) ||
    !(r.verifiedBy === null || text(r.verifiedBy)) ||
    !(r.approvedBy === null || text(r.approvedBy)) ||
    !validStates.has(r.state) ||
    r.currency !== 'ETB' ||
    typeof r.notes !== 'string' ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.updatedAt) ||
    !Array.isArray(r.allowedActions) ||
    !r.allowedActions.every(a => allowanceDecisionActions.includes(a)) ||
    typeof r.selfApprovalBlocked !== 'boolean' ||
    typeof r.selfDisburseBlocked !== 'boolean' ||
    !canReadAllowanceRecord(identity, r)
  ) return false
  if (!amountsVisible && r.amountMinor !== null) return false
  if (amountsVisible && (r.amountMinor === null || !money(r.amountMinor) || r.amountMinor <= 0)) return false
  if (!amountsVisible && r.budgetAvailableMinor !== null) return false
  return true
}

function validHistory(entries: unknown): entries is AllowanceHistoryEntry[] {
  return (
    Array.isArray(entries) &&
    entries.every(
      h =>
        h && !hasSecretKey(h) &&
        text(h.id) &&
        validActions.has(h.action) &&
        text(h.actorId) &&
        text(h.actorName) &&
        instant(h.at) &&
        validStates.has(h.state) &&
        typeof h.reason === 'string' &&
        typeof h.overrideByAdmin === 'boolean',
    )
  )
}

export function canEditAllowanceRecord(
  identity: Identity,
  row: { projectId: string; state: AllowanceState },
): boolean {
  if (!canCreateAllowance(identity)) return false
  if (row.state !== 'DRAFT' && row.state !== 'RETURNED') return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === row.projectId)
  )
}

export function mapAllowances(value: unknown, identity: Identity): AllowanceSnapshot {
  const d = value as AllowanceSnapshot
  if (!canReadAllowances(identity)) return fail()
  const amountsExpected = canSeeAllowanceAmounts(identity)
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) ||
    d.canCreate !== canCreateAllowance(identity) ||
    d.amountsVisible !== amountsExpected ||
    !Array.isArray(d.projects) || !Array.isArray(d.branches) || !Array.isArray(d.records)
  ) return fail()

  const seen = new Set<string>()
  for (const r of d.records) {
    if (!validRecord(r, identity, amountsExpected) || seen.has(r.id)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapAllowanceOptions(value: unknown, identity: Identity): AllowanceOptions {
  const d = value as AllowanceOptions
  if (!canCreateAllowance(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) ||
    !Array.isArray(d.projects) || !Array.isArray(d.budgets) ||
    !Array.isArray(d.volunteers) || !Array.isArray(d.supervisors) ||
    !Array.isArray(d.attendances)
  ) return fail()
  return { ...d, identity }
}

export function mapAllowanceDetail(value: unknown, identity: Identity, id: string): AllowanceDetail {
  const d = value as AllowanceDetail
  if (!canReadAllowances(identity)) return fail()
  const amountsExpected = canSeeAllowanceAmounts(identity)
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) ||
    d.amountsVisible !== amountsExpected ||
    !d.record || d.record.id !== id ||
    !validRecord(d.record, identity, amountsExpected) ||
    !validHistory(d.history)
  ) return fail()
  return { ...d, identity }
}

export function mapAllowanceSaved(
  value: unknown,
  identity: Identity,
  expected: { id?: string; version?: number },
) {
  const d = value as { record: AllowanceRecord; history: AllowanceHistoryEntry[]; replayed: boolean }
  if (!canReadAllowances(identity)) return fail()
  const amountsExpected = canSeeAllowanceAmounts(identity)
  if (
    !d || hasSecretKey(d) || typeof d.replayed !== 'boolean' ||
    !d.record || !validRecord(d.record, identity, amountsExpected) ||
    !validHistory(d.history) ||
    (expected.id !== undefined && d.record.id !== expected.id) ||
    (expected.version !== undefined && d.record.version !== expected.version + 1)
  ) return fail()
  return { identity, record: d.record, history: d.history, replayed: d.replayed }
}
