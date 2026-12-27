import type { Identity } from './auth'
import { AreaError, canCreateArea } from './areas'
import { activityStates, allocationStates, type ActivityState, type AllocationState } from './activities'
import { validProjectDate } from './projects'

export const assignmentStates = ['ACTIVE', 'COMPLETED', 'TERMINATED'] as const
export type AssignmentState = typeof assignmentStates[number]

export const conflictPolicies = ['WARN_ALLOW', 'BLOCK'] as const
export type ConflictPolicy = typeof conflictPolicies[number]

export const assignmentVariants = ['global', 'branch', 'area', 'volunteer_manager', 'project', 'supervisor', 'volunteer'] as const
export type AssignmentVariant = typeof assignmentVariants[number]

export interface AssignmentValues {
  facilityId: string | null
  facilityName: string | null
  supervisorId: string | null
  supervisorName: string | null
  startDate: string
  endDate: string
  state: AssignmentState
}

export interface AssignmentHistoryEntry {
  id: string
  actorId: string
  actor: string
  at: string
  action: 'CREATE' | 'UPDATE' | 'COMPLETE' | 'TERMINATE'
  reason: string | null
  before?: AssignmentValues
  after?: AssignmentValues
}

export interface AssignmentRecord {
  id: string
  activityId: string
  activityCode: string
  activityTitle: string
  projectId: string | null
  projectName: string | null
  areaAllocationId: string
  areaId: string
  areaName: string
  branchAllocationId: string
  branchId: string
  branchName: string
  facilityId: string | null
  facilityName: string | null
  volunteerId: string
  volunteerName: string
  supervisorId: string | null
  supervisorName: string | null
  historicalSupervisorIds: string[]
  startDate: string
  endDate: string
  state: AssignmentState
  conflictAcknowledged: boolean
  submittedAttendance: number
  pendingAttendance: number
  verifiedAttendance: number
  rejectedAttendance: number
  needsSupervisor: boolean
  version: number
  createdAt: string
  updatedAt: string
  history: AssignmentHistoryEntry[]
}

export interface AssignmentBranchOption {
  id: string
  areaId: string
  name: string
  state: 'ACTIVE' | 'ARCHIVED'
}

export interface AssignmentWorkOption {
  allocationId: string
  areaAllocationId: string
  activityId: string
  activityCode: string
  activityTitle: string
  projectId: string | null
  projectName: string | null
  areaId: string
  areaName: string
  branchId: string
  branchName: string
  target: number
  assigned: number
  remaining: number
  activityStartDate: string
  dueDate: string
  activityState: ActivityState
  state: AllocationState
}

export interface VolunteerActiveAssignmentWindow {
  id: string
  allocationId: string
  activityTitle: string
  branchName: string
  startDate: string
  endDate: string
}

export interface AssignmentVolunteerOption {
  id: string
  name: string
  branchId: string
  state: 'ACTIVE' | 'INACTIVE'
  activeAssignments: VolunteerActiveAssignmentWindow[]
}

export interface AssignmentSupervisorOption {
  id: string
  name: string
  branchIds: string[]
}

export interface AssignmentFacilityOption {
  id: string
  branchId: string
  name: string
  state: 'ACTIVE' | 'ARCHIVED'
}

export interface AssignmentSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  variant: AssignmentVariant
  conflictPolicy: ConflictPolicy
  branches: AssignmentBranchOption[]
  workOptions: AssignmentWorkOption[]
  volunteers: AssignmentVolunteerOption[]
  supervisors: AssignmentSupervisorOption[]
  facilities: AssignmentFacilityOption[]
  records: AssignmentRecord[]
}

export interface AssignmentInput {
  allocationId: string
  volunteerId: string
  supervisorId: string | null
  facilityId: string | null
  startDate: string
  endDate: string
  conflictAcknowledged: boolean
  reason: string
  idempotencyKey: string
}

export interface AssignmentEditInput {
  id: string
  version: number
  supervisorId: string | null
  facilityId: string | null
  startDate: string
  endDate: string
  state: AssignmentState
  conflictAcknowledged: boolean
  reason: string
  idempotencyKey: string
}

export interface AssignmentAttendanceItem {
  id: string
  assignmentId: string
  volunteerId: string
  volunteerName: string
  date: string
  checkInTime: string | null
  checkOutTime: string | null
  attendance: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  verification: 'PENDING' | 'VERIFIED' | 'REJECTED'
  evidence: boolean
  evidenceLabel: string | null
  locationState: 'CAPTURED' | 'DENIED' | 'TIMEOUT' | 'UNAVAILABLE' | 'LOW_ACCURACY' | 'NOT_REQUESTED'
  locationNote: string | null
  notes: string
  assignedSupervisorId: string | null
  assignedSupervisorName: string | null
  reviewedById: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  decisionReason: string | null
  overrideByAdmin: boolean
  version: number
  submittedAt: string
  updatedAt: string
}

export interface AssignmentImpact {
  ownerId: string
  assignmentId: string
  version: number
  branchTarget: number
  branchAssigned: number
  activityStartDate: string
  branchDueDate: string
  activityState: ActivityState
  branchState: AllocationState
  submittedAttendance: number
  pendingAttendance: number
  verifiedAttendance: number
  rejectedAttendance: number
  activeConflicts: VolunteerActiveAssignmentWindow[]
}

export interface AssignmentDetail {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  conflictPolicy: ConflictPolicy
  record: AssignmentRecord
  impact: AssignmentImpact
  attendance: AssignmentAttendanceItem[]
  supervisors: AssignmentSupervisorOption[]
  facilities: AssignmentFacilityOption[]
}

export interface AssignmentService {
  load(signal?: AbortSignal): Promise<AssignmentSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<AssignmentDetail>
  impact(id: string, signal?: AbortSignal): Promise<AssignmentImpact>
  create(input: AssignmentInput, signal?: AbortSignal): Promise<{ identity: Identity; record: AssignmentRecord; snapshot: AssignmentSnapshot; replayed: boolean }>
  update(input: AssignmentEditInput, signal?: AbortSignal): Promise<{ detail: AssignmentDetail; replayed: boolean }>
}

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const hasPiiKey = (v: unknown) => !!v && typeof v === 'object' && ['email', 'phone', 'birthDate', 'gender', 'documents'].some(k => k in v)

export function canScheduleAssignments(i: Identity): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g => g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id)
}

export function canScheduleBranch(i: Identity, branchId: string): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i) || !text(branchId)) return false
  return i.grants.some(g => g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && g.scope.id === branchId)
}

export function canReadAssignments(i: Identity): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g =>
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id) ||
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id) ||
    (g.role === 'VOLUNTEER_MANAGER' && ['global', 'area', 'branch'].includes(g.scope.kind) && (g.scope.kind !== 'global' || g.scope.id === '*') && !!g.scope.id) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!g.scope.id) ||
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id))
}

export function canReadAssignmentRecord(
  i: Identity,
  r: Pick<AssignmentRecord, 'areaId' | 'branchId' | 'projectId' | 'volunteerId' | 'supervisorId'> & { historicalSupervisorIds?: readonly string[] },
): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g =>
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && g.scope.id === r.branchId) ||
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === r.areaId) ||
    (g.role === 'VOLUNTEER_MANAGER' && (
      (g.scope.kind === 'global' && g.scope.id === '*') ||
      (g.scope.kind === 'area' && g.scope.id === r.areaId) ||
      (g.scope.kind === 'branch' && g.scope.id === r.branchId)
    )) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!r.projectId && g.scope.id === r.projectId) ||
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id &&
      (r.supervisorId === i.id || (r.historicalSupervisorIds?.includes(i.id) ?? false))) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id && r.volunteerId === i.id))
}

export function canManageAssignment(i: Identity, branchId: string): boolean {
  return canScheduleBranch(i, branchId)
}

export function assignmentVariant(i: Identity): AssignmentVariant {
  if (canCreateArea(i)) return 'global'
  if (i.grants.some(g => g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id)) return 'branch'
  if (i.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id)) return 'area'
  if (i.grants.some(g => g.role === 'VOLUNTEER_MANAGER')) return 'volunteer_manager'
  if (i.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!g.scope.id)) return 'project'
  if (i.grants.some(g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id)) return 'supervisor'
  return 'volunteer'
}

export function detectAssignmentConflicts(
  volunteer: AssignmentVolunteerOption | undefined,
  allocationId: string,
  startDate: string,
  endDate: string,
  excludeAssignmentId?: string,
): { duplicate: boolean; overlaps: VolunteerActiveAssignmentWindow[] } {
  if (!volunteer || !text(allocationId)) return { duplicate: false, overlaps: [] }
  const others = excludeAssignmentId
    ? volunteer.activeAssignments.filter(a => a.id !== excludeAssignmentId)
    : volunteer.activeAssignments
  const duplicate = others.some(a => a.allocationId === allocationId)
  if (!validProjectDate(startDate) || !validProjectDate(endDate) || startDate > endDate) {
    return { duplicate, overlaps: [] }
  }
  const overlaps = others.filter(
    a => a.allocationId !== allocationId && a.startDate <= endDate && startDate <= a.endDate,
  )
  return { duplicate, overlaps }
}

export type AssignmentEditBlockCode =
  | 'forbidden'
  | 'alreadyEnded'
  | 'noChange'
  | 'invalidDates'
  | 'dateBounds'
  | 'invalidSupervisor'
  | 'invalidFacility'
  | 'completePending'
  | 'conflictBlocked'
  | 'conflictAck'
  | null

export const assignmentValues = (
  r: Pick<AssignmentValues, 'facilityId' | 'facilityName' | 'supervisorId' | 'supervisorName' | 'startDate' | 'endDate' | 'state'>,
): AssignmentValues => ({
  facilityId: r.facilityId,
  facilityName: r.facilityName,
  supervisorId: r.supervisorId,
  supervisorName: r.supervisorName,
  startDate: r.startDate,
  endDate: r.endDate,
  state: r.state,
})

export function assignmentEditBlocked(
  old: AssignmentRecord,
  input: Pick<AssignmentEditInput, 'facilityId' | 'supervisorId' | 'startDate' | 'endDate' | 'state' | 'conflictAcknowledged'>,
  context: {
    identity: Identity
    conflictPolicy: ConflictPolicy
    impact: AssignmentImpact
    supervisors: AssignmentSupervisorOption[]
    facilities: AssignmentFacilityOption[]
  },
): AssignmentEditBlockCode {
  if (!canManageAssignment(context.identity, old.branchId)) return 'forbidden'
  if (old.state !== 'ACTIVE') return 'alreadyEnded'

  const normFac = input.facilityId?.trim() || null
  const normSup = input.supervisorId?.trim() || null
  if (
    normFac === old.facilityId &&
    normSup === old.supervisorId &&
    input.startDate === old.startDate &&
    input.endDate === old.endDate &&
    input.state === old.state
  ) return 'noChange'

  if (!validProjectDate(input.startDate) || !validProjectDate(input.endDate) || input.startDate > input.endDate) return 'invalidDates'
  if (input.startDate < context.impact.activityStartDate || input.endDate > context.impact.branchDueDate) return 'dateBounds'

  if (normSup !== null && normSup !== old.supervisorId) {
    const sup = context.supervisors.find(s => s.id === normSup)
    if (!sup || !sup.branchIds.includes(old.branchId)) return 'invalidSupervisor'
  }
  if (normFac !== null && normFac !== old.facilityId) {
    const fac = context.facilities.find(f => f.id === normFac)
    if (!fac || fac.branchId !== old.branchId || fac.state !== 'ACTIVE') return 'invalidFacility'
  }
  if (input.state === 'COMPLETED' && context.impact.pendingAttendance > 0) return 'completePending'

  if (input.state === 'ACTIVE') {
    const overlaps = context.impact.activeConflicts.filter(
      a => a.id !== old.id && a.startDate <= input.endDate && input.startDate <= a.endDate,
    )
    if (overlaps.length) {
      if (context.conflictPolicy === 'BLOCK') return 'conflictBlocked'
      if (!input.conflictAcknowledged) return 'conflictAck'
    }
  }
  return null
}

export function normalizeAssignmentEditInput(input: AssignmentEditInput): AssignmentEditInput {
  return {
    id: input.id.trim(),
    version: input.version,
    supervisorId: input.supervisorId && input.supervisorId.trim() ? input.supervisorId.trim() : null,
    facilityId: input.facilityId && input.facilityId.trim() ? input.facilityId.trim() : null,
    startDate: input.startDate,
    endDate: input.endDate,
    state: input.state,
    conflictAcknowledged: Boolean(input.conflictAcknowledged),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function validateAssignmentEdit(
  input: AssignmentEditInput,
  context?: {
    identity: Identity
    conflictPolicy: ConflictPolicy
    old: AssignmentRecord
    impact: AssignmentImpact
    supervisors: AssignmentSupervisorOption[]
    facilities: AssignmentFacilityOption[]
  },
): AssignmentEditInput {
  const n = normalizeAssignmentEditInput(input)
  if (
    !n.id ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !assignmentStates.includes(n.state) ||
    !validProjectDate(n.startDate) ||
    !validProjectDate(n.endDate) ||
    n.startDate > n.endDate ||
    n.reason.length < 5 ||
    n.reason.length > 500 ||
    !n.idempotencyKey ||
    n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  if (context) {
    const blocked = assignmentEditBlocked(context.old, n, context)
    if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
    if (blocked === 'noChange' || blocked === 'invalidDates' || blocked === 'dateBounds' || blocked === 'invalidSupervisor' || blocked === 'invalidFacility' || blocked === 'conflictAck') {
      throw new AreaError('VALIDATION')
    }
    if (blocked) throw new AreaError('IMPACT_BLOCKED')
  }
  return n
}

export type AssignmentBlockCode =
  | 'forbidden'
  | 'inactiveActivity'
  | 'capacityFull'
  | 'inactiveVolunteer'
  | 'wrongBranch'
  | 'invalidSupervisor'
  | 'invalidFacility'
  | 'duplicateAssignment'
  | 'conflictBlocked'
  | 'conflictAck'
  | null

export function assignmentScheduleBlocked(
  input: Pick<AssignmentInput, 'allocationId' | 'volunteerId' | 'supervisorId' | 'facilityId' | 'startDate' | 'endDate' | 'conflictAcknowledged'>,
  context: {
    identity: Identity
    conflictPolicy: ConflictPolicy
    workOptions: AssignmentWorkOption[]
    volunteers: AssignmentVolunteerOption[]
    supervisors: AssignmentSupervisorOption[]
    facilities: AssignmentFacilityOption[]
  },
): AssignmentBlockCode {
  if (!canScheduleAssignments(context.identity)) return 'forbidden'
  const work = context.workOptions.find(w => w.allocationId === input.allocationId.trim())
  if (!work) return 'inactiveActivity'
  if (!canScheduleBranch(context.identity, work.branchId)) return 'forbidden'
  if (!['OPEN', 'IN_PROGRESS'].includes(work.activityState)) return 'inactiveActivity'
  if (work.remaining < 1) return 'capacityFull'

  const vol = context.volunteers.find(v => v.id === input.volunteerId.trim())
  if (!vol || vol.state !== 'ACTIVE') return 'inactiveVolunteer'
  if (vol.branchId !== work.branchId) return 'wrongBranch'

  if (input.supervisorId !== null) {
    const sup = context.supervisors.find(s => s.id === input.supervisorId)
    if (!sup || !sup.branchIds.includes(work.branchId)) return 'invalidSupervisor'
  }
  if (input.facilityId !== null) {
    const fac = context.facilities.find(f => f.id === input.facilityId)
    if (!fac || fac.branchId !== work.branchId || fac.state !== 'ACTIVE') return 'invalidFacility'
  }

  const conflicts = detectAssignmentConflicts(vol, work.allocationId, input.startDate, input.endDate)
  if (conflicts.duplicate) return 'duplicateAssignment'
  if (conflicts.overlaps.length) {
    if (context.conflictPolicy === 'BLOCK') return 'conflictBlocked'
    if (!input.conflictAcknowledged) return 'conflictAck'
  }
  return null
}

export function normalizeAssignmentInput(input: AssignmentInput): AssignmentInput {
  return {
    allocationId: input.allocationId.trim(),
    volunteerId: input.volunteerId.trim(),
    supervisorId: input.supervisorId && input.supervisorId.trim() ? input.supervisorId.trim() : null,
    facilityId: input.facilityId && input.facilityId.trim() ? input.facilityId.trim() : null,
    startDate: input.startDate,
    endDate: input.endDate,
    conflictAcknowledged: Boolean(input.conflictAcknowledged),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function validateAssignmentInput(
  input: AssignmentInput,
  context?: {
    identity: Identity
    conflictPolicy: ConflictPolicy
    workOptions: AssignmentWorkOption[]
    volunteers: AssignmentVolunteerOption[]
    supervisors: AssignmentSupervisorOption[]
    facilities: AssignmentFacilityOption[]
  },
): AssignmentInput {
  const n = normalizeAssignmentInput(input)
  if (
    !n.allocationId ||
    !n.volunteerId ||
    !validProjectDate(n.startDate) ||
    !validProjectDate(n.endDate) ||
    n.startDate > n.endDate ||
    n.reason.length < 5 ||
    n.reason.length > 500 ||
    !n.idempotencyKey ||
    n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  if (context) {
    const work = context.workOptions.find(w => w.allocationId === n.allocationId)
    if (!work) throw new AreaError('NOT_FOUND')
    if (n.startDate < work.activityStartDate || n.endDate > work.dueDate) throw new AreaError('VALIDATION')
    const blocked = assignmentScheduleBlocked(n, context)
    if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
    if (blocked === 'duplicateAssignment') throw new AreaError('DUPLICATE')
    if (blocked === 'conflictBlocked' || blocked === 'capacityFull' || blocked === 'inactiveActivity' || blocked === 'inactiveVolunteer') {
      throw new AreaError('IMPACT_BLOCKED')
    }
    if (blocked) throw new AreaError('VALIDATION')
  }
  return n
}

function validateAssignmentValues(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false
  const val = v as AssignmentValues
  return (
    (val.facilityId === null && val.facilityName === null || (text(val.facilityId) && text(val.facilityName))) &&
    (val.supervisorId === null && val.supervisorName === null || (text(val.supervisorId) && text(val.supervisorName))) &&
    validProjectDate(val.startDate) && validProjectDate(val.endDate) && val.startDate <= val.endDate &&
    assignmentStates.includes(val.state)
  )
}

function validateRecord(r: AssignmentRecord, identity: Identity): boolean {
  if (
    !r || hasPiiKey(r) || !text(r.id) || !text(r.activityId) || !text(r.activityCode) || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(r.activityCode) || !text(r.activityTitle) ||
    !(r.projectId === null && r.projectName === null || (text(r.projectId) && text(r.projectName))) ||
    !text(r.areaAllocationId) || !text(r.areaId) || !text(r.areaName) ||
    !text(r.branchAllocationId) || !text(r.branchId) || !text(r.branchName) ||
    !(r.facilityId === null && r.facilityName === null || (text(r.facilityId) && text(r.facilityName))) ||
    !text(r.volunteerId) || !text(r.volunteerName) ||
    !(r.supervisorId === null && r.supervisorName === null || (text(r.supervisorId) && text(r.supervisorName))) ||
    !Array.isArray(r.historicalSupervisorIds) || r.historicalSupervisorIds.some(s => !text(s)) ||
    new Set(r.historicalSupervisorIds).size !== r.historicalSupervisorIds.length ||
    !validProjectDate(r.startDate) || !validProjectDate(r.endDate) || r.startDate > r.endDate ||
    !assignmentStates.includes(r.state) ||
    typeof r.conflictAcknowledged !== 'boolean' ||
    !Number.isSafeInteger(r.submittedAttendance) || r.submittedAttendance < 0 ||
    !Number.isSafeInteger(r.pendingAttendance) || r.pendingAttendance < 0 ||
    !Number.isSafeInteger(r.verifiedAttendance) || r.verifiedAttendance < 0 ||
    !Number.isSafeInteger(r.rejectedAttendance) || r.rejectedAttendance < 0 ||
    r.pendingAttendance + r.verifiedAttendance + r.rejectedAttendance > r.submittedAttendance ||
    r.needsSupervisor !== (r.state === 'ACTIVE' && r.supervisorId === null) ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.createdAt) || !instant(r.updatedAt) || Date.parse(r.updatedAt) < Date.parse(r.createdAt) ||
    !Array.isArray(r.history) || !canReadAssignmentRecord(identity, r)
  ) return false

  const seenHist = new Set<string>()
  let prev = r.createdAt
  for (const h of r.history) {
    if (
      !h || !text(h.id) || seenHist.has(h.id) || !text(h.actorId) || !text(h.actor) ||
      !instant(h.at) || Date.parse(h.at) < Date.parse(prev) || Date.parse(h.at) > Date.parse(r.updatedAt) ||
      !['CREATE', 'UPDATE', 'COMPLETE', 'TERMINATE'].includes(h.action) ||
      !(h.reason === null || typeof h.reason === 'string') ||
      (h.action === 'CREATE' && (h.before !== undefined || h.after !== undefined)) ||
      !((h.before === undefined && h.after === undefined) || (validateAssignmentValues(h.before) && validateAssignmentValues(h.after)))
    ) return false
    seenHist.add(h.id)
    prev = h.at
  }
  return true
}

export function mapAssignments(value: unknown, identity: Identity): AssignmentSnapshot {
  const d = value as AssignmentSnapshot
  if (
    !d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !canReadAssignments(identity) ||
    !assignmentVariants.includes(d.variant) || !conflictPolicies.includes(d.conflictPolicy) ||
    !Array.isArray(d.branches) || !Array.isArray(d.workOptions) || !Array.isArray(d.volunteers) ||
    !Array.isArray(d.supervisors) || !Array.isArray(d.facilities) || !Array.isArray(d.records)
  ) return fail()

  const canWrite = canScheduleAssignments(identity)
  if (!canWrite && (d.workOptions.length || d.volunteers.length || d.supervisors.length || d.facilities.length)) return fail()

  const branchIds = new Set<string>()
  for (const b of d.branches) {
    if (!b || !text(b.id) || branchIds.has(b.id) || !text(b.areaId) || !text(b.name) || !['ACTIVE', 'ARCHIVED'].includes(b.state)) return fail()
    branchIds.add(b.id)
  }

  const seenWork = new Set<string>()
  for (const w of d.workOptions) {
    if (
      !w || !text(w.allocationId) || seenWork.has(w.allocationId) || !text(w.areaAllocationId) ||
      !text(w.activityId) || !text(w.activityCode) || !text(w.activityTitle) ||
      !(w.projectId === null && w.projectName === null || (text(w.projectId) && text(w.projectName))) ||
      !text(w.areaId) || !text(w.areaName) || !text(w.branchId) || !text(w.branchName) ||
      !canScheduleBranch(identity, w.branchId) ||
      !Number.isSafeInteger(w.target) || w.target < 1 ||
      !Number.isSafeInteger(w.assigned) || w.assigned < 0 || w.assigned > w.target ||
      !Number.isSafeInteger(w.remaining) || w.remaining !== w.target - w.assigned ||
      !validProjectDate(w.activityStartDate) || !validProjectDate(w.dueDate) || w.activityStartDate > w.dueDate ||
      !activityStates.includes(w.activityState) || !['OPEN', 'IN_PROGRESS'].includes(w.state === 'ASSIGNED' || w.state === 'IN_PROGRESS' ? w.activityState : '') ||
      !allocationStates.includes(w.state)
    ) return fail()
    seenWork.add(w.allocationId)
  }

  const seenVol = new Set<string>()
  for (const v of d.volunteers) {
    if (
      !v || hasPiiKey(v) || !text(v.id) || seenVol.has(v.id) || !text(v.name) || !text(v.branchId) ||
      !canScheduleBranch(identity, v.branchId) || !['ACTIVE', 'INACTIVE'].includes(v.state) ||
      !Array.isArray(v.activeAssignments) ||
      v.activeAssignments.some(a =>
        !a || !text(a.id) || !text(a.allocationId) || !text(a.activityTitle) || !text(a.branchName) ||
        !validProjectDate(a.startDate) || !validProjectDate(a.endDate) || a.startDate > a.endDate)
    ) return fail()
    seenVol.add(v.id)
  }

  const seenSup = new Set<string>()
  for (const s of d.supervisors) {
    if (
      !s || hasPiiKey(s) || !text(s.id) || seenSup.has(s.id) || !text(s.name) ||
      !Array.isArray(s.branchIds) || !s.branchIds.length ||
      s.branchIds.some(bid => !text(bid) || !canScheduleBranch(identity, bid))
    ) return fail()
    seenSup.add(s.id)
  }

  const seenFac = new Set<string>()
  for (const f of d.facilities) {
    if (
      !f || !text(f.id) || seenFac.has(f.id) || !text(f.branchId) || !canScheduleBranch(identity, f.branchId) ||
      !text(f.name) || !['ACTIVE', 'ARCHIVED'].includes(f.state)
    ) return fail()
    seenFac.add(f.id)
  }

  const seenRec = new Set<string>()
  for (const r of d.records) {
    if (!r || seenRec.has(r.id) || !validateRecord(r, identity)) return fail()
    seenRec.add(r.id)
  }

  return { ...d, identity }
}

function validateConflictWindows(windows: VolunteerActiveAssignmentWindow[]): boolean {
  const seen = new Set<string>()
  for (const a of windows) {
    if (
      !a || !text(a.id) || seen.has(a.id) || !text(a.allocationId) || !text(a.activityTitle) ||
      !text(a.branchName) || !validProjectDate(a.startDate) || !validProjectDate(a.endDate) || a.startDate > a.endDate
    ) return false
    seen.add(a.id)
  }
  return true
}

export function mapAssignmentImpact(value: unknown, identity: Identity, expectedId: string): AssignmentImpact {
  const d = value as AssignmentImpact
  if (
    !d || d.ownerId !== identity.id || !text(d.assignmentId) || d.assignmentId !== expectedId ||
    !Number.isSafeInteger(d.version) || d.version < 1 ||
    !Number.isSafeInteger(d.branchTarget) || d.branchTarget < 1 ||
    !Number.isSafeInteger(d.branchAssigned) || d.branchAssigned < 0 ||
    !validProjectDate(d.activityStartDate) || !validProjectDate(d.branchDueDate) || d.activityStartDate > d.branchDueDate ||
    !activityStates.includes(d.activityState) || !allocationStates.includes(d.branchState) ||
    !Number.isSafeInteger(d.submittedAttendance) || d.submittedAttendance < 0 ||
    !Number.isSafeInteger(d.pendingAttendance) || d.pendingAttendance < 0 ||
    !Number.isSafeInteger(d.verifiedAttendance) || d.verifiedAttendance < 0 ||
    !Number.isSafeInteger(d.rejectedAttendance) || d.rejectedAttendance < 0 ||
    d.pendingAttendance + d.verifiedAttendance + d.rejectedAttendance > d.submittedAttendance ||
    !Array.isArray(d.activeConflicts) || !validateConflictWindows(d.activeConflicts)
  ) return fail()
  return d
}

const hhmm = (v: unknown) => v === null || (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v))

function validateAttendanceItem(item: AssignmentAttendanceItem, r: AssignmentRecord): boolean {
  if (
    !item || hasPiiKey(item) || !text(item.id) || item.assignmentId !== r.id || item.volunteerId !== r.volunteerId ||
    !text(item.volunteerName) || !validProjectDate(item.date) ||
    !hhmm(item.checkInTime) || !hhmm(item.checkOutTime) ||
    !['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(item.attendance) ||
    !['PENDING', 'VERIFIED', 'REJECTED'].includes(item.verification) ||
    typeof item.evidence !== 'boolean' || !(item.evidenceLabel === null || text(item.evidenceLabel)) ||
    !['CAPTURED', 'DENIED', 'TIMEOUT', 'UNAVAILABLE', 'LOW_ACCURACY', 'NOT_REQUESTED'].includes(item.locationState) ||
    !(item.locationNote === null || typeof item.locationNote === 'string') ||
    typeof item.notes !== 'string' ||
    !(item.assignedSupervisorId === null && item.assignedSupervisorName === null || (text(item.assignedSupervisorId) && text(item.assignedSupervisorName))) ||
    !(item.reviewedById === null && item.reviewedByName === null && item.reviewedAt === null || (text(item.reviewedById) && text(item.reviewedByName) && instant(item.reviewedAt))) ||
    !(item.decisionReason === null || typeof item.decisionReason === 'string') ||
    typeof item.overrideByAdmin !== 'boolean' ||
    !Number.isSafeInteger(item.version) || item.version < 1 ||
    !instant(item.submittedAt) || !instant(item.updatedAt) || Date.parse(item.updatedAt) < Date.parse(item.submittedAt)
  ) return false
  if (item.checkInTime && item.checkOutTime && item.checkInTime >= item.checkOutTime) return false
  return true
}

export function mapAssignmentDetail(value: unknown, identity: Identity, expectedId: string): AssignmentDetail {
  const d = value as AssignmentDetail
  if (
    !d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) ||
    !canReadAssignments(identity) || !conflictPolicies.includes(d.conflictPolicy) ||
    !d.record || d.record.id !== expectedId || !validateRecord(d.record, identity) ||
    !Array.isArray(d.attendance) || !Array.isArray(d.supervisors) || !Array.isArray(d.facilities)
  ) return fail()

  const impact = mapAssignmentImpact(d.impact, identity, expectedId)
  if (
    impact.version !== d.record.version ||
    impact.submittedAttendance !== d.record.submittedAttendance ||
    impact.pendingAttendance !== d.record.pendingAttendance ||
    impact.verifiedAttendance !== d.record.verifiedAttendance ||
    impact.rejectedAttendance !== d.record.rejectedAttendance
  ) return fail()

  const seenAtt = new Set<string>()
  for (const item of d.attendance) {
    if (seenAtt.has(item.id) || !validateAttendanceItem(item, d.record)) return fail()
    seenAtt.add(item.id)
  }
  if (
    d.attendance.length !== impact.submittedAttendance ||
    d.attendance.filter(a => a.verification === 'PENDING').length !== impact.pendingAttendance ||
    d.attendance.filter(a => a.verification === 'VERIFIED').length !== impact.verifiedAttendance ||
    d.attendance.filter(a => a.verification === 'REJECTED').length !== impact.rejectedAttendance
  ) return fail()

  const canManage = canManageAssignment(identity, d.record.branchId)
  if (!canManage && (d.supervisors.length || d.facilities.length || impact.activeConflicts.length)) return fail()

  const seenSup = new Set<string>()
  for (const s of d.supervisors) {
    if (
      !s || hasPiiKey(s) || !text(s.id) || seenSup.has(s.id) || !text(s.name) ||
      !Array.isArray(s.branchIds) || !s.branchIds.includes(d.record.branchId)
    ) return fail()
    seenSup.add(s.id)
  }
  const seenFac = new Set<string>()
  for (const f of d.facilities) {
    if (!f || !text(f.id) || seenFac.has(f.id) || f.branchId !== d.record.branchId || !text(f.name) || !['ACTIVE', 'ARCHIVED'].includes(f.state)) return fail()
    seenFac.add(f.id)
  }

  return { ...d, identity, impact }
}

export function mapAssignmentCreated(value: unknown, identity: Identity, input: AssignmentInput) {
  const d = value as { record: AssignmentRecord; snapshot: AssignmentSnapshot; replayed: boolean }
  const i = validateAssignmentInput(input)
  const s = mapAssignments(d?.snapshot, identity)
  const r = d?.record
  if (
    !canScheduleAssignments(identity) || typeof d?.replayed !== 'boolean' ||
    !r || !validateRecord(r, identity) ||
    r.branchAllocationId !== i.allocationId || r.volunteerId !== i.volunteerId ||
    r.supervisorId !== i.supervisorId || r.facilityId !== i.facilityId ||
    r.startDate !== i.startDate || r.endDate !== i.endDate ||
    r.conflictAcknowledged !== i.conflictAcknowledged || r.state !== 'ACTIVE' || r.version !== 1 ||
    !r.history.length || r.history[0]?.action !== 'CREATE' || r.history[0]?.actorId !== identity.id ||
    r.history[0]?.reason !== i.reason || !s.records.some(row => row.id === r.id) ||
    !canScheduleBranch(identity, r.branchId)
  ) return fail()
  return { identity, record: r, snapshot: s, replayed: d.replayed }
}

export function mapAssignmentUpdated(value: unknown, identity: Identity, input: AssignmentEditInput): { detail: AssignmentDetail; replayed: boolean } {
  const d = value as { detail: AssignmentDetail; replayed: boolean }
  const n = validateAssignmentEdit(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const detail = mapAssignmentDetail(d.detail, identity, n.id)
  const r = detail.record
  const last = r.history.at(-1)
  const expectedAction = n.state === 'COMPLETED' ? 'COMPLETE' : n.state === 'TERMINATED' ? 'TERMINATE' : 'UPDATE'
  if (
    !canManageAssignment(identity, r.branchId) ||
    r.facilityId !== n.facilityId ||
    r.supervisorId !== n.supervisorId ||
    r.startDate !== n.startDate ||
    r.endDate !== n.endDate ||
    r.state !== n.state ||
    r.version !== n.version + 1 ||
    !last || last.actorId !== identity.id || last.action !== expectedAction || last.reason !== n.reason ||
    !last.before || !last.after
  ) return fail()
  return { detail, replayed: d.replayed }
}
