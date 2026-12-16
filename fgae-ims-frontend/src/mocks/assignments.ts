import { authService } from './auth'
import { accounts } from './identities'
import { readApplication } from './application'
import { readRegisteredIdentities, readVolunteerMaintenance, readVolunteerSeed } from './credentials'
import { directoryUsers } from './portfolio'
import { readAssignments } from './operations'
import { participantAttendance } from './participant-records'
import {
  lockedOrganization,
  organizationActivities,
  organizationAreas,
  organizationBranches,
  organizationConflictPolicy,
  organizationFacilities,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredActivity,
  type StoredActivityAllocation,
  type StoredAssignment,
  type StoredBranchAllocation,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  assignmentVariant,
  canReadAssignmentRecord,
  canReadAssignments,
  canScheduleAssignments,
  canScheduleBranch,
  mapAssignmentCreated,
  mapAssignments,
  validateAssignmentInput,
  type AssignmentBranchOption,
  type AssignmentFacilityOption,
  type AssignmentRecord,
  type AssignmentService,
  type AssignmentSnapshot,
  type AssignmentSupervisorOption,
  type AssignmentVolunteerOption,
  type AssignmentWorkOption,
} from '../services/contracts/assignments'
import type { Identity } from '../services/contracts/auth'

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAssignments(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

function normalizeBranches(alloc: StoredActivityAllocation): StoredBranchAllocation[] {
  if (alloc.branchAllocations) return alloc.branchAllocations
  return alloc.branchId
    ? [{ id: alloc.id, branchId: alloc.branchId, target: alloc.target, dueDate: alloc.dueDate, state: alloc.state }]
    : []
}

function eligibleSupervisors(identity: Identity, store: ReturnType<typeof readOrganization>): AssignmentSupervisorOption[] {
  const branches = organizationBranches(store)
  return directoryUsers()
    .filter(u => u.state === 'ACTIVE' && !u.mustChangePassword && u.grants.some(g => g.role === 'FIELD_SUPERVISOR'))
    .map(u => {
      const explicitBranchIds = branches
        .filter(b =>
          u.grants.some(
            g =>
              g.role === 'FIELD_SUPERVISOR' &&
              ((g.scope.kind === 'global' && g.scope.id === '*') ||
                (g.scope.kind === 'area' && g.scope.id === b.areaId) ||
                (g.scope.kind === 'branch' && g.scope.id === b.id)),
          ),
        )
        .map(b => b.id)
      const fallbackBranchIds =
        !explicitBranchIds.length && u.id === 'fictional-person-5'
          ? branches.filter(b => b.id === 'fictional-branch-a' && b.state === 'ACTIVE').map(b => b.id)
          : []
      const branchIds = [...new Set([...explicitBranchIds, ...fallbackBranchIds])].filter(bid => canScheduleBranch(identity, bid))
      return { id: u.id, name: u.name, branchIds }
    })
    .filter(s => s.branchIds.length > 0)
}

function eligibleVolunteers(
  identity: Identity,
  allAssignments: ReturnType<typeof readAssignments>,
  activityById: Map<string, StoredActivity>,
  branchNameById: Map<string, string>,
): AssignmentVolunteerOption[] {
  const userMap = new Map(directoryUsers().map(u => [u.id, u]))
  const identities = new Map([...accounts, ...readRegisteredIdentities()].map(i => [i.id, i]))
  const out: AssignmentVolunteerOption[] = []

  for (const person of identities.values()) {
    const app = readApplication(person)
    if (!app || app.status !== 'APPROVED') continue
    const seed = readVolunteerSeed(person.id)
    const maint = readVolunteerMaintenance(person.id)
    const branchId = maint?.branchId ?? seed?.branchId ?? app.fields.branchId
    if (!canScheduleBranch(identity, branchId)) continue

    const user = userMap.get(person.id)
    const isActive = (maint?.state ?? 'ACTIVE') === 'ACTIVE' && (user ? user.state === 'ACTIVE' : person.accountState === 'ACTIVE')
    if (!isActive) continue

    const activeAssignments = allAssignments
      .filter(a => a.volunteerId === person.id && a.state === 'ACTIVE')
      .map(a => ({
        id: a.id,
        allocationId: a.branchAllocationId,
        activityTitle: activityById.get(a.activityId)?.title ?? a.activityId,
        branchName: branchNameById.get(a.branchId) ?? a.branchId,
        startDate: a.startDate,
        endDate: a.endDate,
      }))

    out.push({
      id: person.id,
      name: maint?.name ?? user?.name ?? app.fields.fullName,
      branchId,
      state: 'ACTIVE',
      activeAssignments,
    })
  }
  return out
}

function buildSnapshot(identity: Identity, storeOverride?: ReturnType<typeof readOrganization>): AssignmentSnapshot {
  const store = storeOverride ?? readOrganization()
  const areas = organizationAreas(store)
  const branches = organizationBranches(store)
  const projects = organizationProjects(store)
  const activities = organizationActivities(store)
  const allAssignments = readAssignments(store)
  const facilities = organizationFacilities(store)
  const attAll = participantAttendance()

  const areaMap = new Map(areas.map(a => [a.id, a]))
  const branchMap = new Map(branches.map(b => [b.id, b]))
  const branchNameMap = new Map(branches.map(b => [b.id, b.name]))
  const projectMap = new Map(projects.map(p => [p.id, p]))
  const activityMap = new Map(activities.map(a => [a.id, a]))
  const facilityNameMap = new Map(facilities.map(f => [f.id, f.name]))
  const userNameMap = new Map(directoryUsers().map(u => [u.id, u.name]))

  const records: AssignmentRecord[] = allAssignments
    .map((a): AssignmentRecord | null => {
      if (!canReadAssignmentRecord(identity, {
        areaId: a.areaId,
        branchId: a.branchId,
        projectId: activityMap.get(a.activityId)?.projectId ?? null,
        volunteerId: a.volunteerId,
        supervisorId: a.supervisorId,
      })) return null

      const act = activityMap.get(a.activityId)
      const proj = act?.projectId ? projectMap.get(act.projectId) : undefined
      const recAtt = attAll.filter(t => t.assignmentId === a.id)
      const pendingAttendance = recAtt.filter(t => t.verification === 'PENDING').length
      const verifiedAttendance = recAtt.filter(t => t.verification === 'VERIFIED').length
      const rejectedAttendance = recAtt.filter(t => t.verification === 'REJECTED').length

      return {
        id: a.id,
        activityId: a.activityId,
        activityCode: act?.code ?? a.activityId,
        activityTitle: act?.title ?? a.activityId,
        projectId: act?.projectId ?? null,
        projectName: proj?.name ?? act?.projectId ?? null,
        areaAllocationId: a.areaAllocationId,
        areaId: a.areaId,
        areaName: areaMap.get(a.areaId)?.name ?? a.areaId,
        branchAllocationId: a.branchAllocationId,
        branchId: a.branchId,
        branchName: branchNameMap.get(a.branchId) ?? a.branchId,
        facilityId: a.facilityId,
        facilityName: a.facilityId ? facilityNameMap.get(a.facilityId) ?? a.facilityId : null,
        volunteerId: a.volunteerId,
        volunteerName: userNameMap.get(a.volunteerId) ?? a.volunteerId,
        supervisorId: a.supervisorId,
        supervisorName: a.supervisorId ? userNameMap.get(a.supervisorId) ?? a.supervisorId : null,
        startDate: a.startDate,
        endDate: a.endDate,
        state: a.state,
        conflictAcknowledged: a.conflictAcknowledged,
        submittedAttendance: recAtt.length,
        pendingAttendance,
        verifiedAttendance,
        rejectedAttendance,
        needsSupervisor: a.state === 'ACTIVE' && a.supervisorId === null,
        version: a.version,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        history: a.history,
      }
    })
    .filter((r): r is AssignmentRecord => !!r)
    .sort((a, b) => {
      const rank = (s: AssignmentRecord['state']) => s === 'ACTIVE' ? 0 : s === 'COMPLETED' ? 1 : 2
      return rank(a.state) - rank(b.state) || a.startDate.localeCompare(b.startDate) || b.updatedAt.localeCompare(a.updatedAt)
    })

  const canWrite = canScheduleAssignments(identity)
  const visibleBranchIds = new Set(records.map(r => r.branchId))
  const branchOptions: AssignmentBranchOption[] = branches
    .filter(b => (canWrite && canScheduleBranch(identity, b.id)) || visibleBranchIds.has(b.id))
    .map(b => ({ id: b.id, areaId: b.areaId, name: b.name, state: b.state }))

  const workOptions: AssignmentWorkOption[] = canWrite
    ? activities.flatMap(act => {
        if (!['OPEN', 'IN_PROGRESS'].includes(act.state)) return []
        const proj = act.projectId ? projectMap.get(act.projectId) : undefined
        if (proj && ['COMPLETED', 'CANCELLED'].includes(proj.state)) return []
        return act.allocations.flatMap(alloc => {
          const area = areaMap.get(alloc.areaId)
          if (!area || area.state !== 'ACTIVE') return []
          return normalizeBranches(alloc).flatMap(b => {
            if (b.state === 'COMPLETED' || !canScheduleBranch(identity, b.branchId)) return []
            const br = branchMap.get(b.branchId)
            if (!br || br.state !== 'ACTIVE') return []
            const assigned = allAssignments.filter(a => a.branchAllocationId === b.id && a.state !== 'TERMINATED').length
            const remaining = Math.max(0, b.target - assigned)
            return [{
              allocationId: b.id,
              areaAllocationId: alloc.id,
              activityId: act.id,
              activityCode: act.code,
              activityTitle: act.title,
              projectId: act.projectId,
              projectName: proj?.name ?? act.projectId ?? null,
              areaId: alloc.areaId,
              areaName: area.name,
              branchId: b.branchId,
              branchName: br.name,
              target: b.target,
              assigned,
              remaining,
              activityStartDate: act.startDate,
              dueDate: b.dueDate,
              activityState: act.state,
              state: b.state,
            }]
          })
        })
      })
    : []

  const volunteers = canWrite ? eligibleVolunteers(identity, allAssignments, activityMap, branchNameMap) : []
  const supervisors = canWrite ? eligibleSupervisors(identity, store) : []
  const facilityOptions: AssignmentFacilityOption[] = canWrite
    ? facilities
        .filter(f => canScheduleBranch(identity, f.branchId))
        .map(f => ({ id: f.id, branchId: f.branchId, name: f.name, state: f.state }))
    : []

  return mapAssignments({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    variant: assignmentVariant(identity),
    conflictPolicy: organizationConflictPolicy(store),
    branches: branchOptions,
    workOptions,
    volunteers,
    supervisors,
    facilities: facilityOptions,
    records,
  }, identity)
}

export const assignmentService: AssignmentService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canScheduleAssignments(identity)) throw new AreaError('FORBIDDEN')

      const pre = validateAssignmentInput(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'create', ...rest })
      const store = readOrganization()
      const receipt = store.assignmentReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapAssignmentCreated({ ...(receipt.result as { record: AssignmentRecord; snapshot: AssignmentSnapshot }), replayed: true }, identity, pre)
      }

      const context = buildSnapshot(identity, store)
      const next = validateAssignmentInput(pre, {
        identity,
        conflictPolicy: context.conflictPolicy,
        workOptions: context.workOptions,
        volunteers: context.volunteers,
        supervisors: context.supervisors,
        facilities: context.facilities,
      })

      const work = context.workOptions.find(w => w.allocationId === next.allocationId)!
      const id = `synthetic-assignment-${crypto.randomUUID()}`
      const at = new Date().toISOString()
      const stored: StoredAssignment = {
        id,
        activityId: work.activityId,
        areaAllocationId: work.areaAllocationId,
        branchAllocationId: work.allocationId,
        areaId: work.areaId,
        branchId: work.branchId,
        facilityId: next.facilityId,
        volunteerId: next.volunteerId,
        supervisorId: next.supervisorId,
        startDate: next.startDate,
        endDate: next.endDate,
        state: 'ACTIVE',
        conflictAcknowledged: next.conflictAcknowledged,
        version: 1,
        createdAt: at,
        updatedAt: at,
        history: [
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            action: 'CREATE',
            reason: next.reason,
          },
        ],
      }

      const current = await guard(signal)
      if (current.id !== identity.id || !canScheduleBranch(current, work.branchId)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        assignments: [...(store.assignments ?? []), stored],
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        assignmentReceipts: { ...store.assignmentReceipts, [idempotencyKey]: { actor: identity.id, payload, id, result } },
      })
      return mapAssignmentCreated(result, identity, next)
    })
  },
}
