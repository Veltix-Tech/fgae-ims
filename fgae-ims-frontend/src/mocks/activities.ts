import { authService } from './auth'
import { assignments } from './operations'
import {
  lockedOrganization,
  organizationActivities,
  organizationAreas,
  organizationBranches,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredActivity,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  canCreateActivity,
  canReadActivities,
  canReadActivityAllocation,
  mapActivities,
  mapActivityCreated,
  validateActivityInput,
  type ActivityAllocation,
  type ActivityRecord,
  type ActivityService,
  type ActivitySnapshot,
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

function buildSnapshot(identity: Identity): ActivitySnapshot {
  const store = readOrganization()
  const areas = organizationAreas(store)
  const branches = organizationBranches(store)
  const projects = organizationProjects(store)
  const areaMap = new Map(areas.map(a => [a.id, a]))
  const branchMap = new Map(branches.map(b => [b.id, b]))
  const projectMap = new Map(projects.map(p => [p.id, p]))

  const records: ActivityRecord[] = organizationActivities(store).flatMap(row => {
    if (!canCreateActivity(identity) && row.state === 'DRAFT') return []
    const project = row.projectId ? projectMap.get(row.projectId) ?? null : null
    const visibleAllocations: ActivityAllocation[] = row.allocations
      .map(alloc => {
        const linked = assignments.filter(a => a.workId === alloc.id)
        const mapped: ActivityAllocation = {
          id: alloc.id,
          areaId: alloc.areaId,
          areaName: areaMap.get(alloc.areaId)?.name ?? alloc.areaId,
          branchId: alloc.branchId,
          branchName: alloc.branchId ? branchMap.get(alloc.branchId)?.name ?? alloc.branchId : null,
          target: alloc.target,
          assigned: linked.length,
          dueDate: alloc.dueDate,
          state: alloc.state,
          needsBranchAllocation: !alloc.branchId && !['COMPLETED', 'CANCELLED'].includes(row.state),
          volunteerIds: [...new Set(linked.map(a => a.volunteerId))],
          supervisorIds: [...new Set(linked.map(a => a.supervisorId).filter((s): s is string => !!s))],
        }
        return mapped
      })
      .filter(alloc => canReadActivityAllocation(identity, { projectId: row.projectId, state: row.state }, alloc))

    if (!visibleAllocations.length) return []
    return [{
      id: row.id,
      code: row.code,
      title: row.title,
      purpose: row.purpose,
      projectId: row.projectId,
      projectName: project ? project.name : null,
      startDate: row.startDate,
      endDate: row.endDate,
      locationRequirement: row.locationRequirement,
      skills: row.skills,
      expectedParticipants: row.expectedParticipants,
      state: row.state,
      version: row.version,
      createdAt: row.createdAt,
      allocations: visibleAllocations,
      history: row.history,
    }]
  })

  const visibleAreaIds = new Set(records.flatMap(r => r.allocations.map(a => a.areaId)))
  const visibleProjectIds = new Set(records.map(r => r.projectId).filter((id): id is string => !!id))

  const areaOptions = areas
    .filter(a => canCreateActivity(identity) || visibleAreaIds.has(a.id) || identity.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === a.id))
    .map(a => ({ id: a.id, name: a.name, state: a.state }))

  const projectOptions = projects
    .filter(p => canCreateActivity(identity) || visibleProjectIds.has(p.id) || identity.grants.some(g => g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === p.id))
    .map(p => ({ id: p.id, code: p.code, name: p.name, startDate: p.startDate, endDate: p.endDate, state: p.state }))

  return mapActivities({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    areas: areaOptions,
    projects: projectOptions,
    records,
  }, identity)
}

export const activityService: ActivityService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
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
}
