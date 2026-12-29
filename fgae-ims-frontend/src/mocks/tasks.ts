import { authService } from './auth'
import { accounts } from './identities'
import { readRegisteredIdentities, findAccount, readProfile } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationAllowances,
  organizationBranches,
  organizationProjects,
  organizationTasks,
  organizationTaskSupervisors,
  readOrganization,
  sampleDepartments,
  writeOrganization,
  type StoredTask,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import {
  canReadProjectTasks,
  canReadSupervisedTasks,
  canWriteProjectTasks,
  mapEligibleVolunteers,
  mapProjectTasks,
  mapSupervisedTasks,
  mapTaskSaved,
  validateProjectTaskInput,
  type EligibleVolunteer,
  type ProjectTaskRecord,
  type TaskService,
} from '../services/contracts/tasks'

function projectAreaId(projectId: string, store = readOrganization()): string {
  if (projectId === 'fictional-project-b') return 'fictional-area-b'
  return organizationAllowances(store).find(a => a.projectId === projectId)?.areaId ?? 'fictional-area-a'
}

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

function hydrate(task: StoredTask, store = readOrganization()): ProjectTaskRecord {
  const projects = organizationProjects(store)
  const deptMap = new Map(sampleDepartments.map(d => [d.id, d.name]))
  const activeSup = organizationTaskSupervisors(store).find(s => s.taskId === task.id && s.status === 'ACTIVE') ?? null
  const names = userMap()
  return {
    id: task.id,
    projectId: task.projectId,
    projectName: projects.find(p => p.id === task.projectId)?.name ?? task.projectId,
    departmentId: task.departmentId,
    departmentName: deptMap.get(task.departmentId) ?? task.departmentId,
    title: task.title,
    description: task.description,
    priority: task.priority,
    startDate: task.startDate,
    dueDate: task.dueDate,
    expectedDeliverables: task.expectedDeliverables,
    supervisorId: activeSup?.supervisorId ?? null,
    supervisorName: activeSup ? names.get(activeSup.supervisorId) ?? activeSup.supervisorId : null,
    version: task.version,
    updatedAt: task.updatedAt,
  }
}

function eligibleForArea(areaId: string, store = readOrganization()): EligibleVolunteer[] {
  const branches = organizationBranches(store)
  const areas = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  const areaBranches = branches.filter(b => b.areaId === areaId)
  const fallbackBranch = areaBranches[0] ?? branches[0]!
  return accounts
    .filter(a => a.grants.some(g => g.role === 'VOLUNTEER'))
    .map(v => ({
      id: v.id,
      name: v.name,
      branchName: fallbackBranch.name,
      areaName: areas.get(areaId) ?? areaId,
      status: v.accountState === 'ACTIVE' ? 'ACTIVE' as const : 'INACTIVE' as const,
    }))
}

async function guardRead(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadProjectTasks(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardSupervised(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadSupervisedTasks(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const taskService: TaskService = {
  async listProjectTasks(projectId, signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const project = organizationProjects(store).find(p => p.id === projectId)
    if (!project) throw new AreaError('NOT_FOUND')
    const areaId = projectAreaId(project.id, store)
    const areaName = organizationAreas(store).find(a => a.id === areaId)?.name ?? areaId
    const tasks = organizationTasks(store)
      .filter(t => t.projectId === projectId)
      .map(t => hydrate(t, store))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))
    return mapProjectTasks(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        projectId: project.id,
        projectName: project.name,
        areaId,
        areaName,
        canWrite: canWriteProjectTasks(identity, project.id),
        departments: sampleDepartments.filter(d => d.isActive).map(({ id, code, name }) => ({ id, code, name })),
        tasks,
      },
      identity,
      projectId,
    )
  },

  async createTask(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardRead(signal)
      if (!canWriteProjectTasks(identity, input.projectId)) throw new AreaError('FORBIDDEN')
      const next = validateProjectTaskInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'task-create', ...rest })
      const store = readOrganization()
      const receipt = store.taskReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskSaved({ ...(receipt.result as { task: ProjectTaskRecord }), replayed: true }, identity)
      }

      if (!organizationProjects(store).some(p => p.id === next.projectId)) throw new AreaError('NOT_FOUND')
      if (!sampleDepartments.some(d => d.id === next.departmentId && d.isActive)) throw new AreaError('VALIDATION')

      const created: StoredTask = {
        id: `task-${crypto.randomUUID().slice(0, 8)}`,
        projectId: next.projectId,
        departmentId: next.departmentId,
        title: next.title,
        description: next.description,
        priority: next.priority,
        startDate: next.startDate,
        dueDate: next.dueDate,
        expectedDeliverables: next.expectedDeliverables,
        version: 1,
        updatedAt: new Date().toISOString(),
      }
      const nextStore = { ...store, tasks: [...organizationTasks(store), created] }
      const task = hydrate(created, nextStore)
      const result = { task, replayed: false }
      writeOrganization({
        ...nextStore,
        taskReceipts: {
          ...store.taskReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapTaskSaved(result, identity)
    })
  },

  async updateTask(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardRead(signal)
      if (!canWriteProjectTasks(identity, input.projectId)) throw new AreaError('FORBIDDEN')
      const next = validateProjectTaskInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'task-update', ...rest })
      const store = readOrganization()
      const receipt = store.taskReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskSaved({ ...(receipt.result as { task: ProjectTaskRecord }), replayed: true }, identity)
      }

      const list = organizationTasks(store)
      const target = list.find(t => t.id === input.taskId && t.projectId === input.projectId)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.version !== input.version) throw new AreaError('CONFLICT')
      if (!sampleDepartments.some(d => d.id === next.departmentId && d.isActive)) throw new AreaError('VALIDATION')

      const updated: StoredTask = {
        ...target,
        departmentId: next.departmentId,
        title: next.title,
        description: next.description,
        priority: next.priority,
        startDate: next.startDate,
        dueDate: next.dueDate,
        expectedDeliverables: next.expectedDeliverables,
        version: target.version + 1,
        updatedAt: new Date().toISOString(),
      }
      const nextStore = { ...store, tasks: list.map(t => (t.id === updated.id ? updated : t)) }
      const task = hydrate(updated, nextStore)
      const result = { task, replayed: false }
      writeOrganization({
        ...nextStore,
        taskReceipts: {
          ...store.taskReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapTaskSaved(result, identity)
    })
  },

  async listSupervisedTasks(signal) {
    const identity = await guardSupervised(signal)
    const store = readOrganization()
    const projects = organizationProjects(store)
    const taskMap = new Map(organizationTasks(store).map(t => [t.id, t]))
    const active = organizationTaskSupervisors(store).filter(
      s => s.status === 'ACTIVE' && (isGlobalAdmin(identity) || s.supervisorId === identity.id),
    )
    const tasks = active
      .flatMap(s => {
        const t = taskMap.get(s.taskId)
        if (!t) return []
        const p = projects.find(x => x.id === t.projectId)
        const areaId = p ? projectAreaId(p.id, store) : 'fictional-area-a'
        return [{
          ...hydrate(t, store),
          eligibleCount: eligibleForArea(areaId, store).length,
          assignedAt: s.assignedAt,
          notes: s.notes,
        }]
      })
      .sort((a, b) => Date.parse(b.assignedAt) - Date.parse(a.assignedAt))

    return mapSupervisedTasks(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        tasks,
      },
      identity,
    )
  },

  async listEligibleVolunteers(taskId, signal) {
    const identity = await guardSupervised(signal)
    const store = readOrganization()
    const task = organizationTasks(store).find(t => t.id === taskId)
    if (!task) throw new AreaError('NOT_FOUND')
    const assigned = organizationTaskSupervisors(store).some(
      s => s.taskId === taskId && s.status === 'ACTIVE' && (isGlobalAdmin(identity) || s.supervisorId === identity.id),
    )
    if (!assigned) throw new AreaError('FORBIDDEN')
    const project = organizationProjects(store).find(p => p.id === task.projectId)
    const areaId = project ? projectAreaId(project.id, store) : 'fictional-area-a'
    return mapEligibleVolunteers(
      {
        taskId,
        volunteers: eligibleForArea(areaId, store),
      },
      identity,
      taskId,
    )
  },
}
