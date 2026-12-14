import type { Identity } from './auth'
import { AreaError, canCreateArea } from './areas'
import { validProjectDate } from './projects'

export const activityStates = ['DRAFT', 'OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const
export type ActivityState = typeof activityStates[number]
export const allocationStates = ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'] as const
export type AllocationState = typeof allocationStates[number]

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
}
export interface ActivityHistoryEntry {
  id: string
  actorId: string
  actor: string
  at: string
  reason: string
  action: 'CREATE'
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
export interface ActivityProjectOption { id: string; code: string; name: string; startDate: string; endDate: string; state: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' }
export interface ActivitySnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  areas: ActivityAreaOption[]
  projects: ActivityProjectOption[]
  records: ActivityRecord[]
}
export interface ActivityAllocationInput {
  areaId: string
  target: number
  dueDate: string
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
export interface ActivityService {
  load(signal?: AbortSignal): Promise<ActivitySnapshot>
  create(input: ActivityInput, signal?: AbortSignal): Promise<{ identity: Identity; record: ActivityRecord; snapshot: ActivitySnapshot; replayed: boolean }>
}

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword
export const canCreateActivity = canCreateArea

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

export function canReadActivityAllocation(i: Identity, record: Pick<ActivityRecord, 'projectId' | 'state'>, allocation: Pick<ActivityAllocation, 'areaId' | 'branchId' | 'volunteerIds' | 'supervisorIds'>): boolean {
  if (canCreateActivity(i)) return true
  if (!ready(i) || record.state === 'DRAFT') return false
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

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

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
    ) return fail()
    ids.add(r.id); codes.add(r.code)
    const rowAreas = new Set<string>()
    let allocated = 0
    for (const a of r.allocations) {
      if (
        !a || !text(a.id) || allocIds.has(a.id) || !text(a.areaId) || rowAreas.has(a.areaId) || !text(a.areaName) ||
        !(a.branchId === null && a.branchName === null || (text(a.branchId) && text(a.branchName))) ||
        !Number.isSafeInteger(a.target) || a.target < 1 || !Number.isSafeInteger(a.assigned) || a.assigned < 0 || a.assigned > a.target ||
        !validProjectDate(a.dueDate) || a.dueDate < r.startDate || a.dueDate > r.endDate ||
        !allocationStates.includes(a.state) ||
        typeof a.needsBranchAllocation !== 'boolean' ||
        a.needsBranchAllocation !== (!a.branchId && !['COMPLETED', 'CANCELLED'].includes(r.state)) ||
        !Array.isArray(a.volunteerIds) || !a.volunteerIds.every(text) || new Set(a.volunteerIds).size !== a.volunteerIds.length ||
        !Array.isArray(a.supervisorIds) || !a.supervisorIds.every(text) || new Set(a.supervisorIds).size !== a.supervisorIds.length ||
        !canReadActivityAllocation(identity, r, a)
      ) return fail()
      allocIds.add(a.id); rowAreas.add(a.areaId); allocated += a.target
    }
    if (allocated > r.expectedParticipants) return fail()
    const historyIds = new Set<string>()
    for (const h of r.history) {
      if (!h || !text(h.id) || historyIds.has(h.id) || !text(h.actorId) || !text(h.actor) || !instant(h.at) || !text(h.reason) || h.action !== 'CREATE') return fail()
      historyIds.add(h.id)
    }
  }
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
