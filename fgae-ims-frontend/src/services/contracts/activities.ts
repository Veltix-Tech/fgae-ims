import type { Identity } from './auth'
import { AreaError, canCreateArea } from './areas'
import { validProjectDate } from './projects'

export const activityStates = ['DRAFT', 'OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const
export type ActivityState = typeof activityStates[number]
export const allocationStates = ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'] as const
export type AllocationState = typeof allocationStates[number]

export interface BranchAllocationRecord {
  id: string
  areaAllocationId: string
  areaId: string
  branchId: string
  branchName: string
  target: number
  assigned: number
  dueDate: string
  state: AllocationState
  volunteerIds: string[]
  supervisorIds: string[]
  attendanceCount: number
  pendingAttendanceCount: number
}
export interface ActivityAllocation {
  id: string
  areaId: string
  areaName: string
  branchId: string | null
  branchName: string | null
  target: number
  assigned: number
  dueDate: string
  state: AllocationState
  needsBranchAllocation: boolean
  volunteerIds: string[]
  supervisorIds: string[]
  branchAllocations?: BranchAllocationRecord[]
}
export interface ActivityAllocationInput {
  areaId: string
  target: number
  dueDate: string
}
export interface ActivityValues {
  code: string
  title: string
  purpose: string
  projectId: string | null
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: number
  state: ActivityState
  allocations: ActivityAllocationInput[]
}
export interface ActivityBranchSnapshotItem {
  areaId: string
  branchId: string
  target: number
  dueDate: string
}
export interface ActivityHistoryEntry {
  id: string
  actorId: string
  actor: string
  at: string
  reason: string
  action: 'CREATE' | 'UPDATE' | 'PUBLISH' | 'START' | 'COMPLETE' | 'CANCEL' | 'REOPEN' | 'ALLOCATE'
  areaId?: string
  before?: ActivityValues
  after?: ActivityValues
  branchBefore?: ActivityBranchSnapshotItem[]
  branchAfter?: ActivityBranchSnapshotItem[]
}
export interface ActivityRecord {
  id: string
  code: string
  title: string
  purpose: string
  projectId: string | null
  projectName: string | null
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: number
  state: ActivityState
  version: number
  createdAt: string
  allocations: ActivityAllocation[]
  history: ActivityHistoryEntry[]
}
export interface ActivityAreaOption { id: string; name: string; state: 'ACTIVE' | 'ARCHIVED' }
export interface ActivityBranchOption { id: string; areaId: string; name: string; state: 'ACTIVE' | 'ARCHIVED' }
export interface ActivityProjectOption { id: string; code: string; name: string; startDate: string; endDate: string; state: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' }
export interface ActivitySnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  areas: ActivityAreaOption[]
  projects: ActivityProjectOption[]
  records: ActivityRecord[]
}
export interface ActivityAreaImpact {
  areaId: string
  branchAllocations: number
  branchTargetSum: number
  assignedSum: number
  minBranchDueDate: string | null
  maxBranchDueDate: string | null
}
export interface ActivityBranchImpact {
  allocationId: string
  areaId: string
  branchId: string
  assigned: number
  attendanceCount: number
  pendingAttendanceCount: number
  verifiedAttendanceCount: number
}
export interface ActivityImpact {
  ownerId: string
  activityId: string
  version: number
  areaAllocations: number
  branchAllocations: number
  activeAssignments: number
  totalAssignments: number
  submittedAttendance: number
  pendingAttendance: number
  verifiedAttendance: number
  rejectedAttendance: number
  minBranchDueDate: string | null
  maxBranchDueDate: string | null
  areaImpacts: ActivityAreaImpact[]
  branchImpacts: ActivityBranchImpact[]
}
export interface ActivityDetailPerson {
  id: string
  name: string
  allocationId: string
  branchId: string | null
  branchName: string | null
  supervisorId: string | null
  supervisorName: string | null
  state: 'ACTIVE' | 'COMPLETED' | 'TERMINATED'
}
export interface ActivityAttendanceItem {
  id: string
  assignmentId: string
  allocationId: string
  volunteerId: string
  volunteerName: string
  date: string
  attendance: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  verification: 'PENDING' | 'VERIFIED' | 'REJECTED'
  evidence: boolean
}
export interface ActivityDetail {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  areas: ActivityAreaOption[]
  branches: ActivityBranchOption[]
  projects: ActivityProjectOption[]
  record: ActivityRecord
  people: ActivityDetailPerson[]
  attendance: ActivityAttendanceItem[]
  impact: ActivityImpact
}
export interface ActivityInput {
  code: string
  title: string
  purpose: string
  projectId: string | null
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: number
  state: 'DRAFT' | 'OPEN'
  allocations: ActivityAllocationInput[]
  reason: string
  idempotencyKey: string
}
export interface ActivityEditInput {
  id: string
  version: number
  code: string
  title: string
  purpose: string
  projectId: string | null
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: number
  state: ActivityState
  allocations: ActivityAllocationInput[]
  reason: string
  cancelAcknowledged?: boolean
  idempotencyKey: string
}
export interface BranchAllocationItemInput {
  branchId: string
  target: number
  dueDate: string
}
export interface BranchAllocationInput {
  activityId: string
  version: number
  areaId: string
  branches: BranchAllocationItemInput[]
  reason: string
  idempotencyKey: string
}
export interface BranchProgressBranchRow {
  allocationId: string
  activityId: string
  activityCode: string
  activityTitle: string
  activityState: ActivityState
  areaId: string
  areaName: string
  branchId: string
  branchName: string
  branchState: 'ACTIVE' | 'ARCHIVED'
  target: number
  assigned: number
  submittedAttendance: number
  verifiedAttendance: number
  pendingAttendance: number
  dueDate: string
  state: AllocationState
  missingSupervisorCount: number
}
export interface BranchProgressAreaRow {
  areaAllocationId: string
  activityId: string
  activityCode: string
  activityTitle: string
  activityState: ActivityState
  projectId: string | null
  projectName: string | null
  startDate: string
  endDate: string
  areaId: string
  areaName: string
  areaTarget: number
  placedTarget: number
  unplacedTarget: number
  assignedTotal: number
  submittedAttendance: number
  verifiedAttendance: number
  pendingAttendance: number
  dueDate: string
  state: AllocationState
  needsBranchAllocation: boolean
  canAllocate: boolean
  branches: BranchProgressBranchRow[]
}
export interface BranchProgressSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  areas: ActivityAreaOption[]
  branches: ActivityBranchOption[]
  records: BranchProgressAreaRow[]
}
export interface ActivityService {
  load(signal?: AbortSignal): Promise<ActivitySnapshot>
  branchProgress(signal?: AbortSignal): Promise<BranchProgressSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<ActivityDetail>
  impact(id: string, signal?: AbortSignal): Promise<ActivityImpact>
  create(input: ActivityInput, signal?: AbortSignal): Promise<{ identity: Identity; record: ActivityRecord; snapshot: ActivitySnapshot; replayed: boolean }>
  update(input: ActivityEditInput, signal?: AbortSignal): Promise<{ identity: Identity; record: ActivityRecord; detail: ActivityDetail; replayed: boolean }>
  allocate(input: BranchAllocationInput, signal?: AbortSignal): Promise<{ identity: Identity; record: ActivityRecord; detail: ActivityDetail; replayed: boolean }>
}

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword
export const canCreateActivity = canCreateArea
export const canEditActivity = canCreateArea

export function canAllocateAreaId(i: Identity, areaId: string): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i) || !text(areaId)) return false
  return i.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === areaId)
}

export function canAllocateActivity(i: Identity, record?: Pick<ActivityRecord, 'state' | 'allocations'>): boolean {
  if (record && (record.state === 'DRAFT' || record.state === 'COMPLETED' || record.state === 'CANCELLED')) return false
  if (canCreateActivity(i)) return true
  if (!ready(i)) return false
  if (record) return record.allocations.some(a => canAllocateAreaId(i, a.areaId))
  return i.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id)
}

export function canReadBranchProgress(i: Identity): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id)
}

export function canReadActivities(i: Identity): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g =>
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id) ||
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id) ||
    (g.role === 'VOLUNTEER_MANAGER' && ['global', 'area', 'branch'].includes(g.scope.kind) && (g.scope.kind !== 'global' || g.scope.id === '*') && !!g.scope.id) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!g.scope.id) ||
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id))
}

export function canReadBranchAllocation(i: Identity, record: Pick<ActivityRecord, 'projectId' | 'state'>, allocation: Pick<ActivityAllocation, 'areaId'>, branch: Pick<BranchAllocationRecord, 'branchId' | 'volunteerIds' | 'supervisorIds'>): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i) || record.state === 'DRAFT') return false
  return i.grants.some(g =>
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === allocation.areaId) ||
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && g.scope.id === branch.branchId) ||
    (g.role === 'VOLUNTEER_MANAGER' && (
      (g.scope.kind === 'global' && g.scope.id === '*') ||
      (g.scope.kind === 'area' && g.scope.id === allocation.areaId) ||
      (g.scope.kind === 'branch' && g.scope.id === branch.branchId)
    )) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!record.projectId && g.scope.id === record.projectId) ||
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id && branch.supervisorIds.includes(i.id)) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id && branch.volunteerIds.includes(i.id)))
}

export function canReadActivityAllocation(i: Identity, record: Pick<ActivityRecord, 'projectId' | 'state'>, allocation: Pick<ActivityAllocation, 'areaId' | 'branchId' | 'volunteerIds' | 'supervisorIds' | 'branchAllocations'>): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i) || record.state === 'DRAFT') return false
  const hasChild = allocation.branchAllocations?.some(b => canReadBranchAllocation(i, record, allocation, b))
  if (hasChild) return true
  return i.grants.some(g =>
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === allocation.areaId) ||
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!allocation.branchId && g.scope.id === allocation.branchId) ||
    (g.role === 'VOLUNTEER_MANAGER' && (
      (g.scope.kind === 'global' && g.scope.id === '*') ||
      (g.scope.kind === 'area' && g.scope.id === allocation.areaId) ||
      (g.scope.kind === 'branch' && !!allocation.branchId && g.scope.id === allocation.branchId)
    )) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!record.projectId && g.scope.id === record.projectId) ||
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id && allocation.supervisorIds.includes(i.id)) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id && allocation.volunteerIds.includes(i.id)))
}

export function activityValues(r: Pick<ActivityValues, 'code' | 'title' | 'purpose' | 'projectId' | 'startDate' | 'endDate' | 'locationRequirement' | 'skills' | 'expectedParticipants' | 'state' | 'allocations'>): ActivityValues {
  return {
    code: r.code,
    title: r.title,
    purpose: r.purpose,
    projectId: r.projectId,
    startDate: r.startDate,
    endDate: r.endDate,
    locationRequirement: r.locationRequirement,
    skills: r.skills,
    expectedParticipants: r.expectedParticipants,
    state: r.state,
    allocations: r.allocations.map(a => ({ areaId: a.areaId, target: a.target, dueDate: a.dueDate })),
  }
}

export function normalizeActivityInput(input: ActivityInput): ActivityInput {
  return {
    code: input.code.trim().toUpperCase(),
    title: input.title.trim(),
    purpose: input.purpose.trim(),
    projectId: input.projectId ? input.projectId.trim() : null,
    startDate: input.startDate,
    endDate: input.endDate,
    locationRequirement: input.locationRequirement.trim(),
    skills: input.skills.trim(),
    expectedParticipants: input.expectedParticipants,
    state: input.state,
    allocations: input.allocations.map(a => ({ areaId: a.areaId.trim(), target: a.target, dueDate: a.dueDate })),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function validateActivityInput(input: ActivityInput, context?: { areas: ActivityAreaOption[]; projects: ActivityProjectOption[] }): ActivityInput {
  const next = normalizeActivityInput(input)
  if (
    !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(next.code) ||
    next.title.length < 2 || next.title.length > 120 ||
    next.purpose.length < 5 || next.purpose.length > 1000 ||
    !validProjectDate(next.startDate) || !validProjectDate(next.endDate) || next.endDate < next.startDate ||
    next.locationRequirement.length < 2 || next.locationRequirement.length > 300 ||
    next.skills.length > 300 ||
    !Number.isSafeInteger(next.expectedParticipants) || next.expectedParticipants < 1 || next.expectedParticipants > 10000 ||
    !['DRAFT', 'OPEN'].includes(next.state) ||
    !Array.isArray(next.allocations) || next.allocations.length < 1 || next.allocations.length > 50 ||
    next.reason.length < 5 || next.reason.length > 500 ||
    !next.idempotencyKey || next.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  const seenAreas = new Set<string>()
  let allocatedTotal = 0
  for (const a of next.allocations) {
    if (!a.areaId || seenAreas.has(a.areaId) || !Number.isSafeInteger(a.target) || a.target < 1 || a.target > next.expectedParticipants || !validProjectDate(a.dueDate) || a.dueDate < next.startDate || a.dueDate > next.endDate) {
      throw new AreaError('VALIDATION')
    }
    if (context && !context.areas.some(area => area.id === a.areaId && area.state === 'ACTIVE')) {
      throw new AreaError('IMPACT_BLOCKED')
    }
    seenAreas.add(a.areaId)
    allocatedTotal += a.target
  }
  if (allocatedTotal > next.expectedParticipants) throw new AreaError('VALIDATION')

  if (next.projectId && context) {
    const project = context.projects.find(p => p.id === next.projectId)
    if (!project || ['COMPLETED', 'CANCELLED'].includes(project.state)) throw new AreaError('IMPACT_BLOCKED')
    if (next.startDate < project.startDate || next.endDate > project.endDate) throw new AreaError('VALIDATION')
  }
  return next
}

export function validateActivityEdit(
  input: ActivityEditInput,
  context?: { areas: ActivityAreaOption[]; projects: ActivityProjectOption[]; existingAreaIds?: Set<string>; existingProjectId?: string | null },
): ActivityEditInput {
  const normalized: ActivityEditInput = {
    id: input.id.trim(),
    version: input.version,
    code: input.code.trim().toUpperCase(),
    title: input.title.trim(),
    purpose: input.purpose.trim(),
    projectId: input.projectId ? input.projectId.trim() : null,
    startDate: input.startDate,
    endDate: input.endDate,
    locationRequirement: input.locationRequirement.trim(),
    skills: input.skills.trim(),
    expectedParticipants: input.expectedParticipants,
    state: input.state,
    allocations: input.allocations.map(a => ({ areaId: a.areaId.trim(), target: a.target, dueDate: a.dueDate })),
    reason: input.reason.trim(),
    cancelAcknowledged: !!input.cancelAcknowledged,
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !normalized.id ||
    !Number.isSafeInteger(normalized.version) || normalized.version < 1 ||
    !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(normalized.code) ||
    normalized.title.length < 2 || normalized.title.length > 120 ||
    normalized.purpose.length < 5 || normalized.purpose.length > 1000 ||
    !validProjectDate(normalized.startDate) || !validProjectDate(normalized.endDate) || normalized.endDate < normalized.startDate ||
    normalized.locationRequirement.length < 2 || normalized.locationRequirement.length > 300 ||
    normalized.skills.length > 300 ||
    !Number.isSafeInteger(normalized.expectedParticipants) || normalized.expectedParticipants < 1 || normalized.expectedParticipants > 10000 ||
    !activityStates.includes(normalized.state) ||
    !Array.isArray(normalized.allocations) || normalized.allocations.length < 1 || normalized.allocations.length > 50 ||
    normalized.reason.length < 5 || normalized.reason.length > 500 ||
    !normalized.idempotencyKey || normalized.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  const seenAreas = new Set<string>()
  let allocatedTotal = 0
  for (const a of normalized.allocations) {
    if (!a.areaId || seenAreas.has(a.areaId) || !Number.isSafeInteger(a.target) || a.target < 1 || a.target > normalized.expectedParticipants || !validProjectDate(a.dueDate) || a.dueDate < normalized.startDate || a.dueDate > normalized.endDate) {
      throw new AreaError('VALIDATION')
    }
    if (context) {
      const area = context.areas.find(row => row.id === a.areaId)
      const isExisting = context.existingAreaIds?.has(a.areaId)
      if (!area || (!isExisting && area.state !== 'ACTIVE')) throw new AreaError('IMPACT_BLOCKED')
    }
    seenAreas.add(a.areaId)
    allocatedTotal += a.target
  }
  if (allocatedTotal > normalized.expectedParticipants) throw new AreaError('VALIDATION')

  if (normalized.projectId && context) {
    const project = context.projects.find(p => p.id === normalized.projectId)
    const keepingSameProject = context.existingProjectId === normalized.projectId
    if (!project || (!keepingSameProject && ['COMPLETED', 'CANCELLED'].includes(project.state))) {
      throw new AreaError('IMPACT_BLOCKED')
    }
    if (normalized.startDate < project.startDate || normalized.endDate > project.endDate) {
      throw new AreaError('VALIDATION')
    }
  }
  return normalized
}

export function activityEditBlocked(
  oldValues: ActivityValues,
  nextValues: ActivityValues,
  impact: ActivityImpact,
  identity: Identity,
  cancelAcknowledged = false,
): 'forbidden' | 'revertDraft' | 'projectLocked' | 'areaRemoved' | 'areaTarget' | 'areaDueDate' | 'complete' | 'cancelPending' | 'cancelAck' | null {
  if (!canEditActivity(identity)) return 'forbidden'
  if (oldValues.state !== 'DRAFT' && nextValues.state === 'DRAFT') return 'revertDraft'
  if (oldValues.projectId !== nextValues.projectId && impact.totalAssignments > 0) return 'projectLocked'

  const nextAreaMap = new Map(nextValues.allocations.map(a => [a.areaId, a]))
  for (const areaImpact of impact.areaImpacts) {
    const nextAlloc = nextAreaMap.get(areaImpact.areaId)
    if (!nextAlloc) {
      if (areaImpact.branchAllocations > 0 || areaImpact.assignedSum > 0) return 'areaRemoved'
      continue
    }
    if (nextAlloc.target < areaImpact.branchTargetSum || nextAlloc.target < areaImpact.assignedSum) return 'areaTarget'
    if (areaImpact.minBranchDueDate && nextValues.startDate > areaImpact.minBranchDueDate) return 'areaDueDate'
    if (areaImpact.maxBranchDueDate && nextAlloc.dueDate < areaImpact.maxBranchDueDate) return 'areaDueDate'
  }

  if (nextValues.state === 'COMPLETED' && oldValues.state !== 'COMPLETED' && (impact.activeAssignments > 0 || impact.pendingAttendance > 0)) {
    return 'complete'
  }
  if (nextValues.state === 'CANCELLED' && oldValues.state !== 'CANCELLED') {
    if (impact.pendingAttendance > 0) return 'cancelPending'
    if ((impact.branchAllocations > 0 || impact.totalAssignments > 0 || impact.submittedAttendance > 0) && !cancelAcknowledged) {
      return 'cancelAck'
    }
  }
  return null
}

export function validateBranchAllocation(
  input: BranchAllocationInput,
  context?: {
    activity: ActivityRecord
    branches: ActivityBranchOption[]
    existingBranches: BranchAllocationRecord[]
  },
): BranchAllocationInput {
  const normalized: BranchAllocationInput = {
    activityId: input.activityId.trim(),
    version: input.version,
    areaId: input.areaId.trim(),
    branches: input.branches.map(b => ({ branchId: b.branchId.trim(), target: b.target, dueDate: b.dueDate })),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !normalized.activityId ||
    !Number.isSafeInteger(normalized.version) || normalized.version < 1 ||
    !normalized.areaId ||
    !Array.isArray(normalized.branches) || normalized.branches.length > 50 ||
    normalized.reason.length < 5 || normalized.reason.length > 500 ||
    !normalized.idempotencyKey || normalized.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  const seenBranches = new Set<string>()
  let allocated = 0
  for (const item of normalized.branches) {
    if (!item.branchId || seenBranches.has(item.branchId) || !Number.isSafeInteger(item.target) || item.target < 1 || item.target > 10000 || !validProjectDate(item.dueDate)) {
      throw new AreaError('VALIDATION')
    }
    seenBranches.add(item.branchId)
    allocated += item.target
  }

  if (context) {
    const { activity, branches, existingBranches } = context
    if (activity.id !== normalized.activityId) throw new AreaError('VALIDATION')
    if (['DRAFT', 'COMPLETED', 'CANCELLED'].includes(activity.state)) throw new AreaError('IMPACT_BLOCKED')
    const parent = activity.allocations.find(a => a.areaId === normalized.areaId)
    if (!parent) throw new AreaError('NOT_FOUND')
    if (allocated > parent.target) throw new AreaError('VALIDATION')
    const existingIds = new Set(existingBranches.map(b => b.branchId))
    for (const item of normalized.branches) {
      if (item.dueDate < activity.startDate || item.dueDate > parent.dueDate) throw new AreaError('VALIDATION')
      const opt = branches.find(b => b.id === item.branchId && b.areaId === normalized.areaId)
      if (!opt || (!existingIds.has(item.branchId) && opt.state !== 'ACTIVE')) {
        throw new AreaError('IMPACT_BLOCKED')
      }
    }
  }

  return normalized
}

export function branchAllocationBlocked(
  input: BranchAllocationInput,
  activity: Pick<ActivityRecord, 'state'>,
  impact: ActivityImpact,
  identity: Identity,
): 'forbidden' | 'closedActivity' | 'removeAssigned' | 'targetBelowAssigned' | null {
  if (!canAllocateAreaId(identity, input.areaId)) return 'forbidden'
  if (['DRAFT', 'COMPLETED', 'CANCELLED'].includes(activity.state)) return 'closedActivity'
  const existingForArea = impact.branchImpacts.filter(b => b.areaId === input.areaId)
  const nextByBranch = new Map(input.branches.map(b => [b.branchId, b]))
  for (const oldBranch of existingForArea) {
    const nextItem = nextByBranch.get(oldBranch.branchId)
    if (!nextItem) {
      if (oldBranch.assigned > 0 || oldBranch.attendanceCount > 0) return 'removeAssigned'
      continue
    }
    if (nextItem.target < oldBranch.assigned) return 'targetBelowAssigned'
  }
  return null
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validValues = (v: unknown): v is ActivityValues => {
  const d = v as ActivityValues
  if (
    !d || !text(d.code) || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(d.code) ||
    !text(d.title) || d.title.length > 120 || !text(d.purpose) || d.purpose.length > 1000 ||
    !(d.projectId === null || text(d.projectId)) ||
    !validProjectDate(d.startDate) || !validProjectDate(d.endDate) || d.endDate < d.startDate ||
    !text(d.locationRequirement) || d.locationRequirement.length > 300 ||
    typeof d.skills !== 'string' || d.skills.length > 300 ||
    !Number.isSafeInteger(d.expectedParticipants) || d.expectedParticipants < 1 ||
    !activityStates.includes(d.state) ||
    !Array.isArray(d.allocations) || !d.allocations.length
  ) return false
  const seen = new Set<string>()
  let total = 0
  for (const a of d.allocations) {
    if (!a || !text(a.areaId) || seen.has(a.areaId) || !Number.isSafeInteger(a.target) || a.target < 1 || !validProjectDate(a.dueDate) || a.dueDate < d.startDate || a.dueDate > d.endDate) return false
    seen.add(a.areaId)
    total += a.target
  }
  return total <= d.expectedParticipants
}
const validBranchItems = (v: unknown): v is ActivityBranchSnapshotItem[] => {
  if (!Array.isArray(v)) return false
  const seen = new Set<string>()
  return v.every(b => b && text(b.areaId) && text(b.branchId) && !seen.has(b.branchId) && (seen.add(b.branchId), true) && Number.isSafeInteger(b.target) && b.target >= 1 && validProjectDate(b.dueDate))
}

function validateRecord(
  r: ActivityRecord,
  identity: Identity,
  ids: Set<string>,
  codes: Set<string>,
  allocIds: Set<string>,
  requireDetailedBranches: boolean,
): boolean {
  if (
    !r || !text(r.id) || ids.has(r.id) || !text(r.code) || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(r.code) || codes.has(r.code) ||
    !text(r.title) || r.title.length > 120 || !text(r.purpose) || r.purpose.length > 1000 ||
    !(r.projectId === null && r.projectName === null || (text(r.projectId) && text(r.projectName))) ||
    !validProjectDate(r.startDate) || !validProjectDate(r.endDate) || r.startDate > r.endDate ||
    !text(r.locationRequirement) || r.locationRequirement.length > 300 ||
    typeof r.skills !== 'string' || r.skills.length > 300 ||
    !Number.isSafeInteger(r.expectedParticipants) || r.expectedParticipants < 1 ||
    !activityStates.includes(r.state) || (!canCreateActivity(identity) && r.state === 'DRAFT') ||
    !Number.isSafeInteger(r.version) || r.version < 1 || !instant(r.createdAt) ||
    !Array.isArray(r.allocations) || !r.allocations.length || !Array.isArray(r.history)
  ) return false
  ids.add(r.id); codes.add(r.code)
  const rowAreas = new Set<string>()
  const branchAllocIds = new Set<string>()
  let allocated = 0
  for (const a of r.allocations) {
    if (
      !a || !text(a.id) || allocIds.has(a.id) || !text(a.areaId) || rowAreas.has(a.areaId) || !text(a.areaName) ||
      !(a.branchId === null && a.branchName === null || (text(a.branchId) && text(a.branchName)) || (a.branchId === null && text(a.branchName) && (a.branchAllocations?.length ?? 0) > 1)) ||
      !Number.isSafeInteger(a.target) || a.target < 1 || !Number.isSafeInteger(a.assigned) || a.assigned < 0 || a.assigned > a.target ||
      !validProjectDate(a.dueDate) || a.dueDate < r.startDate || a.dueDate > r.endDate ||
      !allocationStates.includes(a.state) ||
      typeof a.needsBranchAllocation !== 'boolean' ||
      !Array.isArray(a.volunteerIds) || !a.volunteerIds.every(text) || new Set(a.volunteerIds).size !== a.volunteerIds.length ||
      !Array.isArray(a.supervisorIds) || !a.supervisorIds.every(text) || new Set(a.supervisorIds).size !== a.supervisorIds.length ||
      !canReadActivityAllocation(identity, r, a)
    ) return false
    if (requireDetailedBranches && !Array.isArray(a.branchAllocations)) return false
    if (a.branchAllocations !== undefined) {
      if (!Array.isArray(a.branchAllocations)) return false
      const seenBranches = new Set<string>()
      let branchSum = 0
      for (const b of a.branchAllocations) {
        if (
          !b || !text(b.id) || branchAllocIds.has(b.id) ||
          b.areaAllocationId !== a.id || b.areaId !== a.areaId ||
          !text(b.branchId) || seenBranches.has(b.branchId) || !text(b.branchName) ||
          !Number.isSafeInteger(b.target) || b.target < 1 || !Number.isSafeInteger(b.assigned) || b.assigned < 0 || b.assigned > b.target ||
          !validProjectDate(b.dueDate) || b.dueDate < r.startDate || b.dueDate > a.dueDate ||
          !allocationStates.includes(b.state) ||
          !Array.isArray(b.volunteerIds) || !b.volunteerIds.every(text) || new Set(b.volunteerIds).size !== b.volunteerIds.length ||
          !Array.isArray(b.supervisorIds) || !b.supervisorIds.every(text) || new Set(b.supervisorIds).size !== b.supervisorIds.length ||
          !Number.isSafeInteger(b.attendanceCount) || b.attendanceCount < 0 ||
          !Number.isSafeInteger(b.pendingAttendanceCount) || b.pendingAttendanceCount < 0 || b.pendingAttendanceCount > b.attendanceCount ||
          !canReadBranchAllocation(identity, r, a, b)
        ) return false
        branchAllocIds.add(b.id); seenBranches.add(b.branchId); branchSum += b.target
      }
      if (branchSum > a.target) return false
      const expectedNeedsBranch = a.branchAllocations.length === 0 && !['COMPLETED', 'CANCELLED'].includes(r.state)
      if (a.needsBranchAllocation !== expectedNeedsBranch) return false
    } else if (a.needsBranchAllocation !== (!a.branchId && !['COMPLETED', 'CANCELLED'].includes(r.state))) {
      return false
    }
    allocIds.add(a.id); rowAreas.add(a.areaId); allocated += a.target
  }
  if (allocated > r.expectedParticipants) return false
  const historyIds = new Set<string>()
  const validActions = ['CREATE', 'UPDATE', 'PUBLISH', 'START', 'COMPLETE', 'CANCEL', 'REOPEN', 'ALLOCATE']
  for (const h of r.history) {
    if (!h || !text(h.id) || historyIds.has(h.id) || !text(h.actorId) || !text(h.actor) || !instant(h.at) || !text(h.reason) || !validActions.includes(h.action)) return false
    if (['UPDATE', 'PUBLISH', 'START', 'COMPLETE', 'CANCEL', 'REOPEN'].includes(h.action)) {
      if (canEditActivity(identity) && (!h.before || !h.after)) return false
      if ((h.before !== undefined || h.after !== undefined) && (!validValues(h.before) || !validValues(h.after))) return false
    }
    if (h.action === 'ALLOCATE' && (!text(h.areaId) || !validBranchItems(h.branchBefore) || !validBranchItems(h.branchAfter) || !r.allocations.some(a => a.areaId === h.areaId))) return false
    historyIds.add(h.id)
  }
  return true
}

export function mapActivities(value: unknown, identity: Identity): ActivitySnapshot {
  const d = value as ActivitySnapshot
  if (!canReadActivities(identity) || !d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !Array.isArray(d.areas) || !Array.isArray(d.projects) || !Array.isArray(d.records)) return fail()
  const areaIds = new Set<string>()
  for (const a of d.areas) {
    if (!a || !text(a.id) || areaIds.has(a.id) || !text(a.name) || !['ACTIVE', 'ARCHIVED'].includes(a.state)) return fail()
    areaIds.add(a.id)
  }
  const projectIds = new Set<string>()
  for (const p of d.projects) {
    if (!p || !text(p.id) || projectIds.has(p.id) || !text(p.code) || !text(p.name) || !validProjectDate(p.startDate) || !validProjectDate(p.endDate) || p.startDate > p.endDate || !['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(p.state)) return fail()
    projectIds.add(p.id)
  }
  const ids = new Set<string>(); const codes = new Set<string>(); const allocIds = new Set<string>()
  for (const r of d.records) {
    if (!validateRecord(r, identity, ids, codes, allocIds, false)) return fail()
  }
  return { ...d, identity }
}

export function mapActivityImpact(value: unknown, identity: Identity, id: string): ActivityImpact {
  const d = value as ActivityImpact
  if ((!canEditActivity(identity) && !canAllocateActivity(identity)) || !d || d.ownerId !== identity.id || d.activityId !== id || !Number.isSafeInteger(d.version) || d.version < 1) return fail()
  for (const k of ['areaAllocations', 'branchAllocations', 'activeAssignments', 'totalAssignments', 'submittedAttendance', 'pendingAttendance', 'verifiedAttendance', 'rejectedAttendance'] as const) {
    if (!Number.isSafeInteger(d[k]) || d[k] < 0) return fail()
  }
  if (d.activeAssignments > d.totalAssignments || d.pendingAttendance + d.verifiedAttendance + d.rejectedAttendance > d.submittedAttendance) return fail()
  if ((d.minBranchDueDate !== null && !validProjectDate(d.minBranchDueDate)) || (d.maxBranchDueDate !== null && !validProjectDate(d.maxBranchDueDate))) return fail()
  if ((d.minBranchDueDate === null) !== (d.maxBranchDueDate === null)) return fail()
  if (d.minBranchDueDate && d.maxBranchDueDate && d.minBranchDueDate > d.maxBranchDueDate) return fail()
  if (!Array.isArray(d.areaImpacts) || !Array.isArray(d.branchImpacts)) return fail()
  for (const a of d.areaImpacts) {
    if (!a || !text(a.areaId) || !Number.isSafeInteger(a.branchAllocations) || a.branchAllocations < 0 || !Number.isSafeInteger(a.branchTargetSum) || a.branchTargetSum < 0 || !Number.isSafeInteger(a.assignedSum) || a.assignedSum < 0) return fail()
    if ((a.minBranchDueDate !== null && !validProjectDate(a.minBranchDueDate)) || (a.maxBranchDueDate !== null && !validProjectDate(a.maxBranchDueDate))) return fail()
    if ((a.minBranchDueDate === null) !== (a.maxBranchDueDate === null)) return fail()
    if (a.minBranchDueDate && a.maxBranchDueDate && a.minBranchDueDate > a.maxBranchDueDate) return fail()
  }
  for (const b of d.branchImpacts) {
    if (!b || !text(b.allocationId) || !text(b.areaId) || !text(b.branchId) || !canAllocateAreaId(identity, b.areaId)) return fail()
    if (!Number.isSafeInteger(b.assigned) || b.assigned < 0 || !Number.isSafeInteger(b.attendanceCount) || b.attendanceCount < 0 || !Number.isSafeInteger(b.pendingAttendanceCount) || b.pendingAttendanceCount < 0 || !Number.isSafeInteger(b.verifiedAttendanceCount) || b.verifiedAttendanceCount < 0) return fail()
    if (b.pendingAttendanceCount + b.verifiedAttendanceCount > b.attendanceCount) return fail()
  }
  return d
}

export function mapActivityDetail(value: unknown, identity: Identity, id: string): ActivityDetail {
  const d = value as ActivityDetail
  if (!canReadActivities(identity) || !d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !Array.isArray(d.areas) || !Array.isArray(d.branches) || !Array.isArray(d.projects) || !d.record || d.record.id !== id || !Array.isArray(d.people) || !Array.isArray(d.attendance) || !d.impact) return fail()
  const areaIds = new Set<string>()
  for (const a of d.areas) {
    if (!a || !text(a.id) || areaIds.has(a.id) || !text(a.name) || !['ACTIVE', 'ARCHIVED'].includes(a.state)) return fail()
    areaIds.add(a.id)
  }
  const branchIds = new Set<string>()
  for (const b of d.branches) {
    if (!b || !text(b.id) || branchIds.has(b.id) || !text(b.areaId) || !text(b.name) || !['ACTIVE', 'ARCHIVED'].includes(b.state)) return fail()
    branchIds.add(b.id)
  }
  const projectIds = new Set<string>()
  for (const p of d.projects) {
    if (!p || !text(p.id) || projectIds.has(p.id) || !text(p.code) || !text(p.name) || !validProjectDate(p.startDate) || !validProjectDate(p.endDate) || p.startDate > p.endDate || !['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(p.state)) return fail()
    projectIds.add(p.id)
  }
  const ids = new Set<string>(); const codes = new Set<string>(); const allocIds = new Set<string>()
  if (!validateRecord(d.record, identity, ids, codes, allocIds, true)) return fail()

  const childBranchIds = new Set<string>()
  for (const a of d.record.allocations) {
    for (const b of a.branchAllocations ?? []) childBranchIds.add(b.id)
  }
  const expectedAllocs = new Set([...allocIds, ...childBranchIds])
  const seenAssignments = new Set<string>()
  for (const p of d.people) {
    if (
      !p || !text(p.id) || !text(p.name) || !text(p.allocationId) || !expectedAllocs.has(p.allocationId) ||
      !(p.branchId === null && p.branchName === null || (text(p.branchId) && text(p.branchName))) ||
      !(p.supervisorId === null && p.supervisorName === null || (text(p.supervisorId) && text(p.supervisorName))) ||
      !['ACTIVE', 'COMPLETED', 'TERMINATED'].includes(p.state) ||
      Object.keys(p).some(k => !['id', 'name', 'allocationId', 'branchId', 'branchName', 'supervisorId', 'supervisorName', 'state'].includes(k))
    ) return fail()
  }
  for (const item of d.attendance) {
    if (
      !item || !text(item.id) || seenAssignments.has(item.id) || !text(item.assignmentId) || !text(item.allocationId) || !expectedAllocs.has(item.allocationId) ||
      !text(item.volunteerId) || !text(item.volunteerName) || !validProjectDate(item.date) ||
      !['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(item.attendance) ||
      !['PENDING', 'VERIFIED', 'REJECTED'].includes(item.verification) ||
      typeof item.evidence !== 'boolean'
    ) return fail()
    seenAssignments.add(item.id)
  }

  const imp = d.impact
  if (
    imp.ownerId !== identity.id || imp.activityId !== id || imp.version !== d.record.version ||
    !Number.isSafeInteger(imp.areaAllocations) || imp.areaAllocations !== d.record.allocations.length ||
    !Number.isSafeInteger(imp.branchAllocations) || imp.branchAllocations < 0 ||
    !Number.isSafeInteger(imp.activeAssignments) || imp.activeAssignments < 0 ||
    !Number.isSafeInteger(imp.totalAssignments) || imp.totalAssignments < imp.activeAssignments ||
    !Number.isSafeInteger(imp.submittedAttendance) || imp.submittedAttendance < 0 ||
    !Number.isSafeInteger(imp.pendingAttendance) || imp.pendingAttendance < 0 ||
    !Number.isSafeInteger(imp.verifiedAttendance) || imp.verifiedAttendance < 0 ||
    !Number.isSafeInteger(imp.rejectedAttendance) || imp.rejectedAttendance < 0 ||
    imp.pendingAttendance + imp.verifiedAttendance + imp.rejectedAttendance > imp.submittedAttendance
  ) return fail()
  return { ...d, identity }
}

export function mapActivityCreated(value: unknown, identity: Identity, input: ActivityInput) {
  const d = value as { id: string; snapshot: ActivitySnapshot; replayed: boolean }
  const s = mapActivities(d?.snapshot, identity)
  const i = validateActivityInput(input)
  const r = s.records.find(row => row.id === d?.id)
  if (
    !canCreateActivity(identity) || typeof d.replayed !== 'boolean' || !r ||
    r.code !== i.code || r.title !== i.title || r.purpose !== i.purpose || r.projectId !== i.projectId ||
    r.startDate !== i.startDate || r.endDate !== i.endDate || r.locationRequirement !== i.locationRequirement ||
    r.skills !== i.skills || r.expectedParticipants !== i.expectedParticipants || r.state !== i.state ||
    r.version !== 1 || r.history.length !== 1 || r.history[0]?.actorId !== identity.id || r.history[0]?.reason !== i.reason ||
    r.allocations.length !== i.allocations.length ||
    !i.allocations.every(req => r.allocations.some(a => a.areaId === req.areaId && a.target === req.target && a.dueDate === req.dueDate && a.branchId === null && a.assigned === 0 && a.state === 'ASSIGNED' && a.volunteerIds.length === 0 && a.supervisorIds.length === 0))
  ) return fail()
  return { identity, record: r, snapshot: s, replayed: d.replayed }
}

export function mapActivityUpdated(value: unknown, identity: Identity, input: ActivityEditInput) {
  const d = value as { detail: ActivityDetail; replayed: boolean }
  const i = validateActivityEdit(input)
  const detail = mapActivityDetail(d?.detail, identity, i.id)
  const r = detail.record
  const audit = r.history.at(-1)
  if (
    !canEditActivity(identity) || typeof d.replayed !== 'boolean' ||
    r.code !== i.code || r.title !== i.title || r.purpose !== i.purpose || r.projectId !== i.projectId ||
    r.startDate !== i.startDate || r.endDate !== i.endDate || r.locationRequirement !== i.locationRequirement ||
    r.skills !== i.skills || r.expectedParticipants !== i.expectedParticipants || r.state !== i.state ||
    r.version !== i.version + 1 ||
    r.allocations.length !== i.allocations.length ||
    !i.allocations.every(req => r.allocations.some(a => a.areaId === req.areaId && a.target === req.target && a.dueDate === req.dueDate)) ||
    !audit || audit.actorId !== identity.id || audit.reason !== i.reason || !audit.after ||
    JSON.stringify(audit.after) !== JSON.stringify(activityValues(r))
  ) return fail()
  return { identity, record: r, detail, replayed: d.replayed }
}

export function mapBranchAllocated(value: unknown, identity: Identity, input: BranchAllocationInput) {
  const d = value as { detail: ActivityDetail; replayed: boolean }
  const i = validateBranchAllocation(input)
  if (!canAllocateAreaId(identity, i.areaId) || typeof d?.replayed !== 'boolean') return fail()
  const detail = mapActivityDetail(d?.detail, identity, i.activityId)
  const r = detail.record
  const areaAlloc = r.allocations.find(a => a.areaId === i.areaId)
  const childBranches = areaAlloc?.branchAllocations ?? []
  const audit = r.history.at(-1)
  if (
    !areaAlloc ||
    r.version !== i.version + 1 ||
    childBranches.length !== i.branches.length ||
    !i.branches.every(req => childBranches.some(b => b.branchId === req.branchId && b.target === req.target && b.dueDate === req.dueDate)) ||
    !audit || audit.action !== 'ALLOCATE' || audit.areaId !== i.areaId || audit.actorId !== identity.id || audit.reason !== i.reason ||
    !audit.branchAfter || audit.branchAfter.length !== i.branches.length ||
    !i.branches.every(req => audit.branchAfter!.some(b => b.areaId === i.areaId && b.branchId === req.branchId && b.target === req.target && b.dueDate === req.dueDate))
  ) return fail()
  return { identity, record: r, detail, replayed: d.replayed }
}

export function mapBranchProgress(value: unknown, identity: Identity): BranchProgressSnapshot {
  const d = value as BranchProgressSnapshot
  if (!d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !canReadBranchProgress(identity) || !Array.isArray(d.areas) || !Array.isArray(d.branches) || !Array.isArray(d.records)) {
    return fail()
  }
  const areaIds = new Set<string>()
  for (const a of d.areas) {
    if (!a || !text(a.id) || areaIds.has(a.id) || !text(a.name) || !['ACTIVE', 'ARCHIVED'].includes(a.state) || !canAllocateAreaId(identity, a.id)) return fail()
    areaIds.add(a.id)
  }
  const branchIds = new Set<string>()
  for (const b of d.branches) {
    if (!b || !text(b.id) || branchIds.has(b.id) || !text(b.areaId) || !areaIds.has(b.areaId) || !text(b.name) || !['ACTIVE', 'ARCHIVED'].includes(b.state)) return fail()
    branchIds.add(b.id)
  }
  const seenAreaAlloc = new Set<string>()
  for (const r of d.records) {
    if (
      !r || !text(r.areaAllocationId) || seenAreaAlloc.has(r.areaAllocationId) ||
      !text(r.activityId) || !text(r.activityCode) || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(r.activityCode) || !text(r.activityTitle) ||
      !activityStates.includes(r.activityState) || (!canCreateActivity(identity) && r.activityState === 'DRAFT') ||
      !(r.projectId === null && r.projectName === null || (text(r.projectId) && text(r.projectName))) ||
      !validProjectDate(r.startDate) || !validProjectDate(r.endDate) || r.startDate > r.endDate ||
      !text(r.areaId) || !text(r.areaName) || !canAllocateAreaId(identity, r.areaId) ||
      !Number.isSafeInteger(r.areaTarget) || r.areaTarget < 1 ||
      !Number.isSafeInteger(r.placedTarget) || r.placedTarget < 0 || r.placedTarget > r.areaTarget ||
      !Number.isSafeInteger(r.unplacedTarget) || r.unplacedTarget !== r.areaTarget - r.placedTarget ||
      !Number.isSafeInteger(r.assignedTotal) || r.assignedTotal < 0 ||
      !Number.isSafeInteger(r.submittedAttendance) || r.submittedAttendance < 0 ||
      !Number.isSafeInteger(r.verifiedAttendance) || r.verifiedAttendance < 0 ||
      !Number.isSafeInteger(r.pendingAttendance) || r.pendingAttendance < 0 ||
      r.verifiedAttendance + r.pendingAttendance > r.submittedAttendance ||
      !validProjectDate(r.dueDate) || r.dueDate < r.startDate || r.dueDate > r.endDate ||
      !allocationStates.includes(r.state) ||
      typeof r.needsBranchAllocation !== 'boolean' || !Array.isArray(r.branches) ||
      r.needsBranchAllocation !== (r.branches.length === 0 && !['COMPLETED', 'CANCELLED'].includes(r.activityState)) ||
      r.canAllocate !== (!['DRAFT', 'COMPLETED', 'CANCELLED'].includes(r.activityState) && canAllocateAreaId(identity, r.areaId))
    ) return fail()
    seenAreaAlloc.add(r.areaAllocationId)

    const seenBranches = new Set<string>()
    let placedSum = 0
    let assignedSum = 0
    let subSum = 0
    let verSum = 0
    let pendSum = 0
    for (const b of r.branches) {
      if (
        !b || !text(b.allocationId) || !text(b.branchId) || seenBranches.has(b.branchId) || !text(b.branchName) ||
        !['ACTIVE', 'ARCHIVED'].includes(b.branchState) ||
        b.activityId !== r.activityId || b.activityCode !== r.activityCode || b.activityTitle !== r.activityTitle ||
        b.activityState !== r.activityState || b.areaId !== r.areaId || b.areaName !== r.areaName ||
        !Number.isSafeInteger(b.target) || b.target < 1 ||
        !Number.isSafeInteger(b.assigned) || b.assigned < 0 || b.assigned > b.target ||
        !Number.isSafeInteger(b.submittedAttendance) || b.submittedAttendance < 0 ||
        !Number.isSafeInteger(b.verifiedAttendance) || b.verifiedAttendance < 0 ||
        !Number.isSafeInteger(b.pendingAttendance) || b.pendingAttendance < 0 ||
        b.verifiedAttendance + b.pendingAttendance > b.submittedAttendance ||
        !Number.isSafeInteger(b.missingSupervisorCount) || b.missingSupervisorCount < 0 || b.missingSupervisorCount > b.assigned ||
        !validProjectDate(b.dueDate) || b.dueDate < r.startDate || b.dueDate > r.dueDate ||
        !allocationStates.includes(b.state)
      ) return fail()
      seenBranches.add(b.branchId)
      placedSum += b.target
      assignedSum += b.assigned
      subSum += b.submittedAttendance
      verSum += b.verifiedAttendance
      pendSum += b.pendingAttendance
    }
    if (
      placedSum !== r.placedTarget ||
      assignedSum !== r.assignedTotal ||
      subSum !== r.submittedAttendance ||
      verSum !== r.verifiedAttendance ||
      pendSum !== r.pendingAttendance
    ) return fail()
  }
  return { ...d, identity }
}
