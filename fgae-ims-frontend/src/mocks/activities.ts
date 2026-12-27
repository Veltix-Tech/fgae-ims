import { authService } from './auth'
import { directoryUsers } from './portfolio'
import { readAssignments } from './operations'
import { participantAttendance } from './participant-records'
import {
  lockedOrganization,
  organizationActivities,
  organizationAreas,
  organizationAssignments,
  organizationBranches,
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
  activityEditBlocked,
  activityValues,
  branchAllocationBlocked,
  canAllocateActivity,
  canAllocateAreaId,
  canCreateActivity,
  canEditActivity,
  canReadActivities,
  canReadActivityAllocation,
  canReadBranchAllocation,
  canReadBranchProgress,
  mapActivities,
  mapActivityCreated,
  mapActivityDetail,
  mapActivityImpact,
  mapActivityUpdated,
  mapBranchAllocated,
  mapBranchProgress,
  validateActivityEdit,
  validateActivityInput,
  validateBranchAllocation,
  type ActivityAllocation,
  type ActivityAreaImpact,
  type ActivityAttendanceItem,
  type ActivityBranchImpact,
  type ActivityDetail,
  type ActivityDetailPerson,
  type ActivityHistoryEntry,
  type ActivityImpact,
  type ActivityRecord,
  type ActivityService,
  type ActivitySnapshot,
  type BranchAllocationRecord,
  type BranchProgressAreaRow,
  type BranchProgressBranchRow,
} from '../services/contracts/activities'
import type { Identity } from '../services/contracts/auth'

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadActivities(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

function normalizeBranches(alloc: StoredActivityAllocation): StoredBranchAllocation[] {
  if (alloc.branchAllocations) return alloc.branchAllocations
  return alloc.branchId
    ? [{ id: alloc.id, branchId: alloc.branchId, target: alloc.target, dueDate: alloc.dueDate, state: alloc.state }]
    : []
}

function buildRecord(
  row: StoredActivity,
  identity: Identity,
  areaNameById: Map<string, string>,
  branchNameById: Map<string, string>,
  projectNameById: Map<string, string>,
  allAssignments: ReturnType<typeof readAssignments>,
  attByAssignment: Map<string, ReturnType<typeof participantAttendance>[number][]>,
): ActivityRecord | null {
  if (!canCreateActivity(identity) && row.state === 'DRAFT') return null

  const visibleAllocations: ActivityAllocation[] = row.allocations.flatMap(alloc => {
    const rawBranches = normalizeBranches(alloc)
    const mappedBranches: BranchAllocationRecord[] = rawBranches
      .map(b => {
        const linked = allAssignments.filter(a => a.workId === b.id && a.state !== 'TERMINATED')
        const bAtt = linked.flatMap(a => attByAssignment.get(a.id) ?? [])
        return {
          id: b.id,
          areaAllocationId: alloc.id,
          areaId: alloc.areaId,
          branchId: b.branchId,
          branchName: branchNameById.get(b.branchId) ?? b.branchId,
          target: b.target,
          assigned: linked.length,
          dueDate: b.dueDate,
          state: b.state,
          volunteerIds: [...new Set(linked.map(a => a.volunteerId))],
          supervisorIds: [...new Set(linked.map(a => a.supervisorId).filter((s): s is string => !!s))],
          attendanceCount: bAtt.length,
          pendingAttendanceCount: bAtt.filter(a => a.verification === 'PENDING').length,
        }
      })
      .filter(b => canReadBranchAllocation(identity, { projectId: row.projectId, state: row.state }, { areaId: alloc.areaId }, b))

    const topLinked = allAssignments.filter(a => a.workId === alloc.id && a.state !== 'TERMINATED' && !rawBranches.some(b => b.id === a.workId))
    const combinedVolunteers = [...new Set([...mappedBranches.flatMap(b => b.volunteerIds), ...topLinked.map(a => a.volunteerId)])]
    const combinedSupervisors = [...new Set([...mappedBranches.flatMap(b => b.supervisorIds), ...topLinked.map(a => a.supervisorId).filter((s): s is string => !!s)])]

    const branchId = mappedBranches.length === 1 ? mappedBranches[0]!.branchId : null
    const branchName = mappedBranches.length ? mappedBranches.map(b => b.branchName).join(', ') : null
    const assignedTotal = mappedBranches.reduce((sum, b) => sum + b.assigned, 0) + topLinked.length
    const areaState = mappedBranches.some(b => b.state === 'IN_PROGRESS')
      ? 'IN_PROGRESS'
      : mappedBranches.length && mappedBranches.every(b => b.state === 'COMPLETED')
        ? 'COMPLETED'
        : alloc.state

    const candidate: ActivityAllocation = {
      id: alloc.id,
      areaId: alloc.areaId,
      areaName: areaNameById.get(alloc.areaId) ?? alloc.areaId,
      branchId,
      branchName,
      target: alloc.target,
      assigned: Math.min(alloc.target, assignedTotal),
      dueDate: alloc.dueDate,
      state: areaState,
      needsBranchAllocation: rawBranches.length === 0 && !['COMPLETED', 'CANCELLED'].includes(row.state),
      volunteerIds: combinedVolunteers,
      supervisorIds: combinedSupervisors,
      branchAllocations: mappedBranches,
    }

    return canReadActivityAllocation(identity, { projectId: row.projectId, state: row.state }, candidate) ? [candidate] : []
  })

  if (!visibleAllocations.length) return null
  const visibleAreaIds = new Set(visibleAllocations.map(a => a.areaId))
  const visibleBranchIds = new Set(visibleAllocations.flatMap(a => (a.branchAllocations ?? []).map(b => b.branchId)))

  const history: ActivityHistoryEntry[] = row.history.flatMap(entry => {
    if (entry.action === 'ALLOCATE') {
      if (!entry.areaId || !visibleAreaIds.has(entry.areaId)) return []
      return [{
        ...entry,
        branchBefore: (entry.branchBefore ?? []).filter(b => canEditActivity(identity) || canAllocateAreaId(identity, b.areaId) || visibleBranchIds.has(b.branchId)),
        branchAfter: (entry.branchAfter ?? []).filter(b => canEditActivity(identity) || canAllocateAreaId(identity, b.areaId) || visibleBranchIds.has(b.branchId)),
      }]
    }
    if (!canEditActivity(identity) && entry.action !== 'CREATE') {
      return [{ ...entry, before: undefined, after: undefined }]
    }
    return [entry]
  })

  return {
    id: row.id,
    code: row.code,
    title: row.title,
    purpose: row.purpose,
    projectId: row.projectId,
    projectName: row.projectId ? projectNameById.get(row.projectId) ?? row.projectId : null,
    startDate: row.startDate,
    endDate: row.endDate,
    locationRequirement: row.locationRequirement,
    skills: row.skills,
    expectedParticipants: row.expectedParticipants,
    state: row.state,
    version: row.version,
    createdAt: row.createdAt,
    allocations: visibleAllocations,
    history,
  }
}

function buildSnapshot(identity: Identity): ActivitySnapshot {
  const store = readOrganization()
  const areas = organizationAreas(store)
  const branches = organizationBranches(store)
  const projects = organizationProjects(store)
  const areaMap = new Map(areas.map(a => [a.id, a.name]))
  const branchMap = new Map(branches.map(b => [b.id, b.name]))
  const projectMap = new Map(projects.map(p => [p.id, p.name]))
  const attByAssignment = new Map<string, ReturnType<typeof participantAttendance>[number][]>()
  for (const att of participantAttendance(store)) {
    const list = attByAssignment.get(att.assignmentId) ?? []
    list.push(att)
    attByAssignment.set(att.assignmentId, list)
  }

  const allAssignments = readAssignments(store)
  const records = organizationActivities(store)
    .map(row => buildRecord(row, identity, areaMap, branchMap, projectMap, allAssignments, attByAssignment))
    .filter((r): r is ActivityRecord => !!r)

  const visibleAreaIds = new Set(records.flatMap(r => r.allocations.map(a => a.areaId)))
  const visibleProjectIds = new Set(records.map(r => r.projectId).filter((id): id is string => !!id))

  return mapActivities({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    areas: areas
      .filter(a => canCreateActivity(identity) || visibleAreaIds.has(a.id) || identity.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === a.id))
      .map(a => ({ id: a.id, name: a.name, state: a.state })),
    projects: projects
      .filter(p => canCreateActivity(identity) || visibleProjectIds.has(p.id) || identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === p.id))
      .map(p => ({ id: p.id, code: p.code, name: p.name, startDate: p.startDate, endDate: p.endDate, state: p.state })),
    records,
  }, identity)
}

function computeImpact(
  row: StoredActivity,
  identity: Identity,
  scopeAreaFilter?: Set<string>,
  storeOverride?: ReturnType<typeof readOrganization>,
): ActivityImpact {
  const allAssignments = readAssignments(storeOverride)
  const attAll = participantAttendance(storeOverride)
  const areaImpacts: ActivityAreaImpact[] = []
  const branchImpacts: ActivityBranchImpact[] = []
  const allBranchDueDates: string[] = []
  let activeAssignments = 0
  let totalAssignments = 0
  let submittedAttendance = 0
  let pendingAttendance = 0
  let verifiedAttendance = 0
  let rejectedAttendance = 0
  let branchAllocCount = 0

  for (const alloc of row.allocations) {
    if (scopeAreaFilter && !scopeAreaFilter.has(alloc.areaId)) continue
    const branches = normalizeBranches(alloc)
    const dueDates = branches.map(b => b.dueDate).sort()
    allBranchDueDates.push(...dueDates)
    branchAllocCount += branches.length

    let areaAssigned = 0
    for (const b of branches) {
      const bAssignments = allAssignments.filter(a => a.workId === b.id && a.state !== 'TERMINATED')
      const allHistorical = allAssignments.filter(a => a.workId === b.id)
      const bAtt = attAll.filter(item => allHistorical.some(a => a.id === item.assignmentId))
      const pending = bAtt.filter(item => item.verification === 'PENDING').length
      const verified = bAtt.filter(item => item.verification === 'VERIFIED').length
      const rejected = bAtt.filter(item => item.verification === 'REJECTED').length

      areaAssigned += bAssignments.length
      totalAssignments += allHistorical.length
      if (!['COMPLETED', 'CANCELLED'].includes(row.state) && b.state !== 'COMPLETED') {
        activeAssignments += bAssignments.filter(a => a.state === 'ACTIVE').length
      }
      submittedAttendance += bAtt.length
      pendingAttendance += pending
      verifiedAttendance += verified
      rejectedAttendance += rejected

      if (canAllocateAreaId(identity, alloc.areaId)) {
        branchImpacts.push({
          allocationId: b.id,
          areaId: alloc.areaId,
          branchId: b.branchId,
          assigned: bAssignments.length,
          attendanceCount: bAtt.length,
          pendingAttendanceCount: pending,
          verifiedAttendanceCount: verified,
        })
      }
    }

    areaImpacts.push({
      areaId: alloc.areaId,
      branchAllocations: branches.length,
      branchTargetSum: branches.reduce((s, b) => s + b.target, 0),
      assignedSum: areaAssigned,
      minBranchDueDate: dueDates[0] ?? null,
      maxBranchDueDate: dueDates.at(-1) ?? null,
    })
  }

  allBranchDueDates.sort()
  return {
    ownerId: identity.id,
    activityId: row.id,
    version: row.version,
    areaAllocations: scopeAreaFilter ? areaImpacts.length : row.allocations.length,
    branchAllocations: branchAllocCount,
    activeAssignments,
    totalAssignments,
    submittedAttendance,
    pendingAttendance,
    verifiedAttendance,
    rejectedAttendance,
    minBranchDueDate: allBranchDueDates[0] ?? null,
    maxBranchDueDate: allBranchDueDates.at(-1) ?? null,
    areaImpacts,
    branchImpacts,
  }
}

function buildDetail(id: string, identity: Identity, storeOverride?: ReturnType<typeof readOrganization>): ActivityDetail {
  const store = storeOverride ?? readOrganization()
  const row = organizationActivities(store).find(a => a.id === id)
  if (!row) throw new AreaError('NOT_FOUND')

  const areas = organizationAreas(store)
  const branches = organizationBranches(store)
  const projects = organizationProjects(store)
  const areaMap = new Map(areas.map(a => [a.id, a.name]))
  const branchMap = new Map(branches.map(b => [b.id, b.name]))
  const projectMap = new Map(projects.map(p => [p.id, p.name]))
  const attAll = participantAttendance(store)
  const attByAssignment = new Map<string, typeof attAll>()
  for (const att of attAll) {
    const list = attByAssignment.get(att.assignmentId) ?? []
    list.push(att)
    attByAssignment.set(att.assignmentId, list)
  }

  const allAssignments = readAssignments(store)
  const record = buildRecord(row, identity, areaMap, branchMap, projectMap, allAssignments, attByAssignment)
  if (!record) throw new AreaError('FORBIDDEN')

  const visibleAreaIds = new Set(record.allocations.map(a => a.areaId))
  const users = directoryUsers()
  const userMap = new Map(users.map(u => [u.id, u.name]))

  const people: ActivityDetailPerson[] = []
  const seenAssignmentIds = new Set<string>()
  for (const alloc of record.allocations) {
    for (const branch of alloc.branchAllocations ?? []) {
      for (const a of allAssignments.filter(item => item.workId === branch.id)) {
        const isSelfOnly = !canEditActivity(identity) && !identity.grants.some(g =>
          (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === alloc.areaId) ||
          (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && g.scope.id === branch.branchId) ||
          (g.role === 'VOLUNTEER_MANAGER' && ((g.scope.kind === 'global' && g.scope.id === '*') || (g.scope.kind === 'area' && g.scope.id === alloc.areaId) || (g.scope.kind === 'branch' && g.scope.id === branch.branchId))) ||
          (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!row.projectId && g.scope.id === row.projectId),
        )
        if (isSelfOnly) {
          const isSupervising = identity.grants.some(g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === identity.id) && (a.supervisorId === identity.id || (a.historicalSupervisorIds?.includes(identity.id) ?? false))
          const isOwn = identity.grants.some(g => g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === identity.id) && a.volunteerId === identity.id
          if (!isSupervising && !isOwn) continue
        }
        seenAssignmentIds.add(a.id)
        people.push({
          id: a.volunteerId,
          name: userMap.get(a.volunteerId) ?? a.volunteerId,
          allocationId: branch.id,
          branchId: branch.branchId,
          branchName: branch.branchName,
          supervisorId: a.supervisorId,
          supervisorName: a.supervisorId ? userMap.get(a.supervisorId) ?? a.supervisorId : null,
          state: a.state,
        })
      }
    }
  }

  const attendance: ActivityAttendanceItem[] = attAll
    .filter(item => seenAssignmentIds.has(item.assignmentId))
    .map(item => {
      const a = allAssignments.find(rowA => rowA.id === item.assignmentId)!
      return {
        id: item.id,
        assignmentId: item.assignmentId,
        allocationId: a.workId,
        volunteerId: a.volunteerId,
        volunteerName: userMap.get(a.volunteerId) ?? a.volunteerId,
        date: item.date,
        attendance: item.attendance,
        verification: item.verification,
        evidence: item.evidence,
      }
    })

  const impact = computeImpact(row, identity, canEditActivity(identity) ? undefined : visibleAreaIds, store)
  impact.areaAllocations = record.allocations.length
  if (!canEditActivity(identity)) {
    impact.activeAssignments = people.filter(p => p.state === 'ACTIVE').length
    impact.totalAssignments = people.length
    impact.submittedAttendance = attendance.length
    impact.pendingAttendance = attendance.filter(a => a.verification === 'PENDING').length
    impact.verifiedAttendance = attendance.filter(a => a.verification === 'VERIFIED').length
    impact.rejectedAttendance = attendance.filter(a => a.verification === 'REJECTED').length
  }

  return mapActivityDetail({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    areas: areas
      .filter(a => canCreateActivity(identity) || visibleAreaIds.has(a.id))
      .map(a => ({ id: a.id, name: a.name, state: a.state })),
    branches: branches
      .filter(b => canCreateActivity(identity) || visibleAreaIds.has(b.areaId))
      .map(b => ({ id: b.id, areaId: b.areaId, name: b.name, state: b.state })),
    projects: projects
      .filter(p => canCreateActivity(identity) || row.projectId === p.id)
      .map(p => ({ id: p.id, code: p.code, name: p.name, startDate: p.startDate, endDate: p.endDate, state: p.state })),
    record,
    people,
    attendance,
    impact,
  }, identity, id)
}

export const activityService: ActivityService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async branchProgress(signal) {
    const identity = await guard(signal)
    if (!canReadBranchProgress(identity)) throw new AreaError('FORBIDDEN')
    const store = readOrganization()
    const areas = organizationAreas(store)
    const branches = organizationBranches(store)
    const projects = organizationProjects(store)
    const allAssignments = readAssignments(store)
    const attAll = participantAttendance(store)
    const areaMap = new Map(areas.map(a => [a.id, a]))
    const branchMap = new Map(branches.map(b => [b.id, b]))
    const projectMap = new Map(projects.map(p => [p.id, p.name]))

    const records: BranchProgressAreaRow[] = organizationActivities(store)
      .filter(a => canCreateActivity(identity) || a.state !== 'DRAFT')
      .flatMap(act =>
        act.allocations
          .filter(alloc => canAllocateAreaId(identity, alloc.areaId))
          .map(alloc => {
            const rawBranches = normalizeBranches(alloc)
            const branchRows: BranchProgressBranchRow[] = rawBranches.map(b => {
              const linked = allAssignments.filter(a => a.workId === b.id && a.state !== 'TERMINATED')
              const allBranchHist = allAssignments.filter(a => a.workId === b.id)
              const bAtt = attAll.filter(item => allBranchHist.some(a => a.id === item.assignmentId))
              const branchObj = branchMap.get(b.branchId)
              return {
                allocationId: b.id,
                activityId: act.id,
                activityCode: act.code,
                activityTitle: act.title,
                activityState: act.state,
                areaId: alloc.areaId,
                areaName: areaMap.get(alloc.areaId)?.name ?? alloc.areaId,
                branchId: b.branchId,
                branchName: branchObj?.name ?? b.branchId,
                branchState: branchObj?.state ?? 'ACTIVE',
                target: b.target,
                assigned: linked.length,
                submittedAttendance: bAtt.length,
                verifiedAttendance: bAtt.filter(t => t.verification === 'VERIFIED').length,
                pendingAttendance: bAtt.filter(t => t.verification === 'PENDING').length,
                dueDate: b.dueDate,
                state: b.state,
                missingSupervisorCount: linked.filter(a => a.state === 'ACTIVE' && !a.supervisorId).length,
              }
            })
            const placedTarget = branchRows.reduce((s, b) => s + b.target, 0)
            const assignedTotal = branchRows.reduce((s, b) => s + b.assigned, 0)
            const submittedAttendance = branchRows.reduce((s, b) => s + b.submittedAttendance, 0)
            const verifiedAttendance = branchRows.reduce((s, b) => s + b.verifiedAttendance, 0)
            const pendingAttendance = branchRows.reduce((s, b) => s + b.pendingAttendance, 0)
            const areaState = branchRows.some(b => b.state === 'IN_PROGRESS')
              ? 'IN_PROGRESS'
              : branchRows.length && branchRows.every(b => b.state === 'COMPLETED')
                ? 'COMPLETED'
                : alloc.state
            return {
              areaAllocationId: alloc.id,
              activityId: act.id,
              activityCode: act.code,
              activityTitle: act.title,
              activityState: act.state,
              projectId: act.projectId,
              projectName: act.projectId ? projectMap.get(act.projectId) ?? act.projectId : null,
              startDate: act.startDate,
              endDate: act.endDate,
              areaId: alloc.areaId,
              areaName: areaMap.get(alloc.areaId)?.name ?? alloc.areaId,
              areaTarget: alloc.target,
              placedTarget,
              unplacedTarget: alloc.target - placedTarget,
              assignedTotal,
              submittedAttendance,
              verifiedAttendance,
              pendingAttendance,
              dueDate: alloc.dueDate,
              state: areaState,
              needsBranchAllocation: branchRows.length === 0 && !['COMPLETED', 'CANCELLED'].includes(act.state),
              canAllocate: !['DRAFT', 'COMPLETED', 'CANCELLED'].includes(act.state) && canAllocateAreaId(identity, alloc.areaId),
              branches: branchRows,
            }
          }),
      )

    const scopedAreas = areas
      .filter(a => canAllocateAreaId(identity, a.id))
      .map(a => ({ id: a.id, name: a.name, state: a.state }))
    const scopedAreaSet = new Set(scopedAreas.map(a => a.id))
    const scopedBranches = branches
      .filter(b => scopedAreaSet.has(b.areaId))
      .map(b => ({ id: b.id, areaId: b.areaId, name: b.name, state: b.state }))

    return mapBranchProgress({
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      areas: scopedAreas,
      branches: scopedBranches,
      records,
    }, identity)
  },

  async detail(id, signal) {
    return buildDetail(id, await guard(signal))
  },

  async impact(id, signal) {
    const identity = await guard(signal)
    const row = organizationActivities().find(a => a.id === id)
    if (!row) throw new AreaError('NOT_FOUND')
    if (!canEditActivity(identity) && !canAllocateActivity(identity, { state: row.state, allocations: row.allocations.map(a => ({ ...a, areaName: '', branchName: null, assigned: 0, needsBranchAllocation: false, volunteerIds: [], supervisorIds: [], branchAllocations: undefined })) })) {
      throw new AreaError('FORBIDDEN')
    }
    const visibleAreaIds = canEditActivity(identity)
      ? undefined
      : new Set(row.allocations.filter(a => canAllocateAreaId(identity, a.areaId)).map(a => a.areaId))
    return mapActivityImpact(computeImpact(row, identity, visibleAreaIds), identity, id)
  },

  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canCreateActivity(identity)) throw new AreaError('FORBIDDEN')
      const store = readOrganization()
      const areas = organizationAreas(store).map(a => ({ id: a.id, name: a.name, state: a.state }))
      const projects = organizationProjects(store).map(p => ({ id: p.id, code: p.code, name: p.name, startDate: p.startDate, endDate: p.endDate, state: p.state }))
      const next = validateActivityInput(input, { areas, projects })
      const { idempotencyKey, ...values } = next
      const payload = JSON.stringify(values)
      const old = store.activityReceipts?.[idempotencyKey]
      if (old) {
        if (old.actor !== identity.id || old.payload !== payload) throw new AreaError('CONFLICT')
        const snap = buildSnapshot(identity)
        return mapActivityCreated({ id: old.id, snapshot: snap, replayed: true }, identity, next)
      }
      if (organizationActivities(store).some(a => a.code === next.code || a.title.toLocaleLowerCase() === next.title.toLocaleLowerCase())) {
        throw new AreaError('DUPLICATE')
      }
      const id = `synthetic-work-${crypto.randomUUID()}`
      const at = new Date().toISOString()
      const activity: StoredActivity = {
        id,
        code: next.code,
        title: next.title,
        purpose: next.purpose,
        projectId: next.projectId,
        startDate: next.startDate,
        endDate: next.endDate,
        locationRequirement: next.locationRequirement,
        skills: next.skills,
        expectedParticipants: next.expectedParticipants,
        state: next.state,
        version: 1,
        createdAt: at,
        allocations: next.allocations.map(a => ({
          id: `synthetic-allocation-${crypto.randomUUID()}`,
          areaId: a.areaId,
          branchId: null,
          target: a.target,
          dueDate: a.dueDate,
          state: 'ASSIGNED',
          branchAllocations: [],
        })),
        history: [{ id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at, reason: next.reason, action: 'CREATE' }],
      }
      const current = await guard(signal)
      if (!canCreateActivity(current) || current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()
      writeOrganization({
        ...store,
        activities: [...(store.activities ?? []), activity],
        activityReceipts: { ...store.activityReceipts, [idempotencyKey]: { actor: identity.id, payload, id } },
      })
      const snap = buildSnapshot(identity)
      return mapActivityCreated({ id, snapshot: snap, replayed: false }, identity, next)
    })
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canEditActivity(identity)) throw new AreaError('FORBIDDEN')
      const store = readOrganization()
      const all = organizationActivities(store)
      const old = all.find(a => a.id === input.id.trim())
      const areas = organizationAreas(store).map(a => ({ id: a.id, name: a.name, state: a.state }))
      const projects = organizationProjects(store).map(p => ({ id: p.id, code: p.code, name: p.name, startDate: p.startDate, endDate: p.endDate, state: p.state }))
      const next = validateActivityEdit(input, {
        areas,
        projects,
        existingAreaIds: new Set(old?.allocations.map(a => a.areaId) ?? []),
        existingProjectId: old?.projectId ?? null,
      })

      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'update', ...rest })
      const receipt = store.activityReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.detail) throw new AreaError('CONFLICT')
        return mapActivityUpdated({ detail: receipt.detail, replayed: true }, identity, next)
      }

      if (!old) throw new AreaError('NOT_FOUND')
      if (old.version !== next.version) throw new AreaError('CONFLICT')
      if (all.some(a => a.id !== old.id && (a.code === next.code || a.title.toLocaleLowerCase() === next.title.toLocaleLowerCase()))) {
        throw new AreaError('DUPLICATE')
      }

      const before = activityValues(old)
      const after = activityValues(next)
      if (JSON.stringify(before) === JSON.stringify(after)) throw new AreaError('VALIDATION')

      const impact = computeImpact(old, identity)
      const blocked = activityEditBlocked(before, after, impact, identity, !!next.cancelAcknowledged)
      if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
      if (blocked) throw new AreaError('IMPACT_BLOCKED')

      const action: ActivityHistoryEntry['action'] =
        old.state === next.state
          ? 'UPDATE'
          : next.state === 'CANCELLED'
            ? 'CANCEL'
            : next.state === 'COMPLETED'
              ? 'COMPLETE'
              : old.state === 'CANCELLED'
                ? 'REOPEN'
                : old.state === 'DRAFT' && next.state === 'OPEN'
                  ? 'PUBLISH'
                  : next.state === 'IN_PROGRESS'
                    ? 'START'
                    : 'UPDATE'

      const updatedAllocations: StoredActivityAllocation[] = next.allocations.map(req => {
        const prev = old.allocations.find(a => a.areaId === req.areaId)
        if (!prev) {
          return {
            id: `synthetic-allocation-${crypto.randomUUID()}`,
            areaId: req.areaId,
            branchId: null,
            target: req.target,
            dueDate: req.dueDate,
            state: next.state === 'COMPLETED' ? 'COMPLETED' : 'ASSIGNED',
            branchAllocations: [],
          }
        }
        const prevBranches = normalizeBranches(prev).map(b => ({
          ...b,
          state: next.state === 'COMPLETED' ? 'COMPLETED' as const : next.state === 'IN_PROGRESS' && b.state === 'ASSIGNED' ? b.state : b.state,
        }))
        return {
          ...prev,
          target: req.target,
          dueDate: req.dueDate,
          state: next.state === 'COMPLETED' ? 'COMPLETED' : prev.state,
          branchId: prevBranches.length === 1 ? prevBranches[0]!.branchId : null,
          branchAllocations: prevBranches,
        }
      })

      const at = new Date().toISOString()
      const updated: StoredActivity = {
        ...old,
        code: next.code,
        title: next.title,
        purpose: next.purpose,
        projectId: next.projectId,
        startDate: next.startDate,
        endDate: next.endDate,
        locationRequirement: next.locationRequirement,
        skills: next.skills,
        expectedParticipants: next.expectedParticipants,
        state: next.state,
        version: old.version + 1,
        allocations: updatedAllocations,
        history: [...old.history, { id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at, reason: next.reason, action, before, after }],
      }

      const current = await guard(signal)
      if (!canEditActivity(current) || current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextAssignments: StoredAssignment[] | undefined =
        next.state === 'CANCELLED' && old.state !== 'CANCELLED'
          ? organizationAssignments(store).map(a =>
              a.activityId === old.id && a.state === 'ACTIVE'
                ? {
                    ...a,
                    historicalSupervisorIds: [...new Set([...(a.historicalSupervisorIds ?? []), ...(a.supervisorId ? [a.supervisorId] : [])])],
                    state: 'TERMINATED',
                    version: a.version + 1,
                    updatedAt: at,
                    history: [
                      ...a.history,
                      {
                        id: crypto.randomUUID(),
                        actorId: identity.id,
                        actor: identity.name,
                        at,
                        action: 'TERMINATE',
                        reason: next.reason,
                      },
                    ],
                  }
                : a,
            )
          : store.assignments

      const nextStore = {
        ...store,
        activities: [...(store.activities ?? []).filter(a => a.id !== old.id), updated],
        ...(nextAssignments ? { assignments: nextAssignments } : {}),
      }
      const detail = buildDetail(updated.id, identity, nextStore)
      writeOrganization({
        ...nextStore,
        activityReceipts: { ...store.activityReceipts, [idempotencyKey]: { actor: identity.id, payload, id: updated.id, detail } },
      })
      return mapActivityUpdated({ detail, replayed: false }, identity, next)
    })
  },

  async allocate(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateBranchAllocation(input)
      if (!canAllocateAreaId(identity, pre.areaId)) throw new AreaError('FORBIDDEN')

      const store = readOrganization()
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'allocate', ...rest })
      const receipt = store.activityReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.detail) throw new AreaError('CONFLICT')
        return mapBranchAllocated({ detail: receipt.detail, replayed: true }, identity, pre)
      }

      const old = organizationActivities(store).find(a => a.id === pre.activityId)
      if (!old) throw new AreaError('NOT_FOUND')
      if (old.version !== pre.version) throw new AreaError('CONFLICT')

      const oldAreaAlloc = old.allocations.find(a => a.areaId === pre.areaId)
      if (!oldAreaAlloc) throw new AreaError('NOT_FOUND')

      const branches = organizationBranches(store).map(b => ({ id: b.id, areaId: b.areaId, name: b.name, state: b.state }))
      const existingBranches = normalizeBranches(oldAreaAlloc)
      const next = validateBranchAllocation(pre, {
        activity: {
          ...old,
          projectName: null,
          allocations: old.allocations.map(a => ({ ...a, areaName: a.areaId, branchName: null, assigned: 0, needsBranchAllocation: false, volunteerIds: [], supervisorIds: [], branchAllocations: undefined })),
        },
        branches,
        existingBranches: existingBranches.map(b => ({
          ...b,
          areaAllocationId: oldAreaAlloc.id,
          areaId: oldAreaAlloc.areaId,
          branchName: b.branchId,
          assigned: 0,
          volunteerIds: [],
          supervisorIds: [],
          attendanceCount: 0,
          pendingAttendanceCount: 0,
        })),
      })

      const prevBranchSnapshot = existingBranches.map(b => ({ areaId: pre.areaId, branchId: b.branchId, target: b.target, dueDate: b.dueDate }))
      const nextBranchSnapshot = next.branches.map(b => ({ areaId: pre.areaId, branchId: b.branchId, target: b.target, dueDate: b.dueDate }))
      if (JSON.stringify(prevBranchSnapshot) === JSON.stringify(nextBranchSnapshot)) throw new AreaError('VALIDATION')

      const visibleAreas = canEditActivity(identity) ? undefined : new Set([pre.areaId])
      const impact = computeImpact(old, identity, visibleAreas)
      const blocked = branchAllocationBlocked(next, old, impact, identity)
      if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
      if (blocked) throw new AreaError('IMPACT_BLOCKED')

      const nextBranches: StoredBranchAllocation[] = next.branches.map(item => {
        const kept = existingBranches.find(b => b.branchId === item.branchId)
        return {
          id: kept?.id ?? `synthetic-allocation-${crypto.randomUUID()}`,
          branchId: item.branchId,
          target: item.target,
          dueDate: item.dueDate,
          state: kept?.state ?? 'ASSIGNED',
        }
      })

      const updatedAllocations = old.allocations.map(a =>
        a.areaId === pre.areaId
          ? {
              ...a,
              branchId: nextBranches.length === 1 ? nextBranches[0]!.branchId : null,
              state: nextBranches.length ? a.state : 'ASSIGNED',
              branchAllocations: nextBranches,
            }
          : a,
      )

      const at = new Date().toISOString()
      const updated: StoredActivity = {
        ...old,
        version: old.version + 1,
        allocations: updatedAllocations,
        history: [
          ...old.history,
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            reason: next.reason,
            action: 'ALLOCATE',
            areaId: pre.areaId,
            branchBefore: prevBranchSnapshot,
            branchAfter: nextBranchSnapshot,
          },
        ],
      }

      const current = await guard(signal)
      if (!canAllocateAreaId(current, pre.areaId) || current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        activities: [...(store.activities ?? []).filter(a => a.id !== old.id), updated],
      }
      const detail = buildDetail(updated.id, identity, nextStore)
      writeOrganization({
        ...nextStore,
        activityReceipts: { ...store.activityReceipts, [idempotencyKey]: { actor: identity.id, payload, id: updated.id, detail } },
      })
      return mapBranchAllocated({ detail, replayed: false }, identity, next)
    })
  },
}
