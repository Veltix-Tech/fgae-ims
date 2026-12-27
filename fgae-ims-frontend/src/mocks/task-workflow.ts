import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationAssignments,
  organizationBranches,
  organizationProjects,
  organizationTaskAssignments,
  organizationTaskProgress,
  organizationTasks,
  organizationTaskSupervisors,
  readOrganization,
  sampleDepartments,
  writeOrganization,
  type StoredTaskAssignment,
  type StoredTaskProgressSubmission,
  type StoredTaskSupervisor,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import {
  canAssignTaskSupervisor,
  canAssignVolunteersToTask,
  canReadTaskWorkflow,
  canReviewTaskProgress,
  canSubmitTaskProgress,
  canUpdateTaskAssignmentStatus,
  mapTaskAssignmentSaved,
  mapTaskAssignments,
  mapTaskProgress,
  mapTaskProgressSaved,
  mapTaskSupervisorHistory,
  mapTaskSupervisorSaved,
  validateAssignSupervisorInput,
  validateCreateTaskAssignmentInput,
  validateReviewTaskProgressInput,
  validateTaskProgressInput,
  type TaskAssignmentRecord,
  type TaskProgressSubmissionRecord,
  type TaskSupervisorRecord,
  type TaskWorkflowService,
} from '../services/contracts/task-workflow'
import type { Identity } from '../services/contracts/auth'

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

function supervisorOptions() {
  return accounts
    .filter(a => a.accountState === 'ACTIVE' && a.grants.some(g => g.role === 'FIELD_SUPERVISOR'))
    .map(a => ({ id: a.id, name: a.name, email: a.email }))
}

function hydrateSupervisor(r: StoredTaskSupervisor, names: Map<string, string>): TaskSupervisorRecord {
  return {
    id: r.id,
    taskId: r.taskId,
    supervisorId: r.supervisorId,
    supervisorName: names.get(r.supervisorId) ?? r.supervisorId,
    assignedById: r.assignedById,
    assignedByName: names.get(r.assignedById) ?? r.assignedById,
    status: r.status,
    notes: r.notes,
    assignedAt: r.assignedAt,
    endedAt: r.endedAt,
  }
}

function hydrateAssignment(
  a: StoredTaskAssignment,
  identity: Identity,
  store = readOrganization(),
): TaskAssignmentRecord {
  const names = userMap()
  const task = organizationTasks(store).find(t => t.id === a.taskId)
  const project = task ? organizationProjects(store).find(p => p.id === task.projectId) : undefined
  const dept = task ? sampleDepartments.find(d => d.id === task.departmentId) : undefined
  const volAssign = organizationAssignments(store).find(v => v.id === a.volunteerAssignmentId)
  const branch = volAssign ? organizationBranches(store).find(b => b.id === volAssign.branchId) : undefined
  const area = branch ? organizationAreas(store).find(x => x.id === branch.areaId) : undefined
  const activeSup = organizationTaskSupervisors(store).find(s => s.taskId === a.taskId && s.status === 'ACTIVE') ?? null
  const subs = organizationTaskProgress(store)
    .filter(p => p.taskAssignmentId === a.id)
    .sort((x, y) => Date.parse(y.submittedAt) - Date.parse(x.submittedAt))
  return {
    id: a.id,
    taskId: a.taskId,
    taskTitle: task?.title ?? a.taskId,
    projectId: task?.projectId ?? '',
    projectName: project?.name ?? task?.projectId ?? '',
    departmentName: dept?.name ?? task?.departmentId ?? '',
    volunteerAssignmentId: a.volunteerAssignmentId,
    volunteerId: a.volunteerId,
    volunteerName: names.get(a.volunteerId) ?? a.volunteerId,
    branchName: branch?.name ?? 'Demo branch A',
    areaName: area?.name ?? 'Demo area A',
    supervisorId: activeSup?.supervisorId ?? null,
    supervisorName: activeSup ? names.get(activeSup.supervisorId) ?? activeSup.supervisorId : null,
    assignedByName: names.get(a.assignedById) ?? a.assignedById,
    status: a.status,
    latestProgressPercent: subs[0]?.progressPercent ?? 0,
    submissionCount: subs.length,
    assignedAt: a.assignedAt,
    completedAt: a.completedAt,
    canUpdateStatus: a.status !== 'COMPLETED' && canUpdateTaskAssignmentStatus(identity, a.volunteerId),
    version: a.version,
    updatedAt: a.updatedAt,
  }
}

function hydrateSubmission(s: StoredTaskProgressSubmission, names: Map<string, string>): TaskProgressSubmissionRecord {
  return {
    id: s.id,
    taskAssignmentId: s.taskAssignmentId,
    submittedById: s.submittedById,
    submittedByName: names.get(s.submittedById) ?? s.submittedById,
    progressPercent: s.progressPercent,
    description: s.description,
    workCompleted: s.workCompleted,
    challenges: s.challenges,
    status: s.status,
    submittedAt: s.submittedAt,
    updatedAt: s.updatedAt,
    evidence: s.evidence,
    reviews: s.reviews
      .map(r => ({ ...r, reviewerName: names.get(r.reviewerId) ?? r.reviewerId }))
      .sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt)),
  }
}

function canSeeAssignment(identity: Identity, record: TaskAssignmentRecord): boolean {
  if (isGlobalAdmin(identity)) return true
  if (identity.grants.some(g => ['AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'HR'].includes(g.role))) return true
  if (identity.grants.some(g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || g.scope.id === record.projectId))) {
    return true
  }
  if (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR')) {
    return !record.supervisorId || record.supervisorId === identity.id
  }
  return record.volunteerId === identity.id
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadTaskWorkflow(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const taskWorkflowService: TaskWorkflowService = {
  async listTaskSupervisors(taskId, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const task = organizationTasks(store).find(t => t.id === taskId)
    if (!task) throw new AreaError('NOT_FOUND')
    if (
      !isGlobalAdmin(identity) &&
      identity.grants.every(g => g.role === 'VOLUNTEER')
    ) throw new AreaError('FORBIDDEN')
    const project = organizationProjects(store).find(p => p.id === task.projectId)
    const dept = sampleDepartments.find(d => d.id === task.departmentId)
    const names = userMap()
    const assignments = organizationTaskSupervisors(store)
      .filter(s => s.taskId === taskId)
      .map(s => hydrateSupervisor(s, names))
      .sort((a, b) => Date.parse(b.assignedAt) - Date.parse(a.assignedAt))
    return mapTaskSupervisorHistory(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        taskId: task.id,
        taskTitle: task.title,
        projectId: task.projectId,
        projectName: project?.name ?? task.projectId,
        departmentName: dept?.name ?? task.departmentId,
        canAssign: canAssignTaskSupervisor(identity, task.projectId),
        supervisorOptions: supervisorOptions(),
        assignments,
      },
      identity,
      taskId,
    )
  },

  async assignTaskSupervisor(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateAssignSupervisorInput(input)
      const store = readOrganization()
      const task = organizationTasks(store).find(t => t.id === next.taskId)
      if (!task) throw new AreaError('NOT_FOUND')
      if (!canAssignTaskSupervisor(identity, task.projectId)) throw new AreaError('FORBIDDEN')
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'task-sup-assign', ...rest })
      const receipt = store.taskSupervisorReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskSupervisorSaved({ ...(receipt.result as { record: TaskSupervisorRecord }), replayed: true }, identity)
      }
      if (!supervisorOptions().some(s => s.id === next.supervisorId)) throw new AreaError('VALIDATION')

      const now = new Date().toISOString()
      const existing = organizationTaskSupervisors(store).map(s =>
        s.taskId === next.taskId && s.status === 'ACTIVE'
          ? { ...s, status: 'REASSIGNED' as const, endedAt: now }
          : s,
      )
      const created: StoredTaskSupervisor = {
        id: `tsup-${crypto.randomUUID().slice(0, 8)}`,
        taskId: next.taskId,
        supervisorId: next.supervisorId,
        assignedById: identity.id,
        status: 'ACTIVE',
        notes: next.notes,
        assignedAt: now,
        endedAt: null,
      }
      const record = hydrateSupervisor(created, userMap())
      const result = { record, replayed: false }
      writeOrganization({
        ...store,
        taskSupervisors: [...existing, created],
        taskSupervisorReceipts: {
          ...store.taskSupervisorReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapTaskSupervisorSaved(result, identity)
    })
  },

  async listTaskAssignments(filters, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const projects = organizationProjects(store)
    const names = userMap()
    const branches = organizationBranches(store)
    const areas = organizationAreas(store)
    let records = organizationTaskAssignments(store)
      .map(a => hydrateAssignment(a, identity, store))
      .filter(r => canSeeAssignment(identity, r))
    if (filters?.status) records = records.filter(r => r.status === filters.status)
    if (filters?.taskId) records = records.filter(r => r.taskId === filters.taskId)
    records.sort((a, b) => Date.parse(b.assignedAt) - Date.parse(a.assignedAt))

    const activeTasks = organizationTasks(store).filter(t => {
      const p = projects.find(x => x.id === t.projectId)
      return !p || p.state === 'ACTIVE'
    })
    const activeSupTaskIds = new Set(
      organizationTaskSupervisors(store)
        .filter(s => s.status === 'ACTIVE' && (isGlobalAdmin(identity) || s.supervisorId === identity.id))
        .map(s => s.taskId),
    )
    const taskOptions = activeTasks
      .filter(t => isGlobalAdmin(identity) || activeSupTaskIds.has(t.id))
      .map(t => ({
        id: t.id,
        title: t.title,
        projectId: t.projectId,
        projectName: projects.find(p => p.id === t.projectId)?.name ?? t.projectId,
      }))

    const volunteerAssignmentOptions = organizationAssignments(store)
      .filter(a => a.state === 'ACTIVE')
      .map(a => {
        const branch = branches.find(b => b.id === a.branchId)
        const area = areas.find(x => x.id === (branch?.areaId ?? a.areaId))
        return {
          id: a.id,
          volunteerId: a.volunteerId,
          volunteerName: names.get(a.volunteerId) ?? a.volunteerId,
          branchName: branch?.name ?? a.branchId,
          areaName: area?.name ?? a.areaId,
          status: a.state === 'ACTIVE' ? 'ACTIVE' as const : 'COMPLETED' as const,
        }
      })

    return mapTaskAssignments(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        canAssign: canAssignVolunteersToTask(identity),
        taskOptions,
        volunteerAssignmentOptions,
        records,
      },
      identity,
    )
  },

  async createTaskAssignment(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canAssignVolunteersToTask(identity)) throw new AreaError('FORBIDDEN')
      const next = validateCreateTaskAssignmentInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'tassign-create', ...rest })
      const store = readOrganization()
      const receipt = store.taskAssignmentReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskAssignmentSaved({ ...(receipt.result as { record: TaskAssignmentRecord }), replayed: true }, identity)
      }

      const task = organizationTasks(store).find(t => t.id === next.taskId)
      const volAssign = organizationAssignments(store).find(v => v.id === next.volunteerAssignmentId)
      if (!task || !volAssign) throw new AreaError('NOT_FOUND')
      const project = organizationProjects(store).find(p => p.id === task.projectId)
      if (project && project.state !== 'ACTIVE') throw new AreaError('VALIDATION')
      if (volAssign.state !== 'ACTIVE') throw new AreaError('VALIDATION')
      if (!isGlobalAdmin(identity)) {
        const assigned = organizationTaskSupervisors(store).some(
          s => s.taskId === task.id && s.status === 'ACTIVE' && s.supervisorId === identity.id,
        )
        if (!assigned) throw new AreaError('FORBIDDEN')
      }
      const list = organizationTaskAssignments(store)
      if (list.some(a => a.taskId === next.taskId && a.volunteerAssignmentId === next.volunteerAssignmentId)) {
        throw new AreaError('DUPLICATE')
      }

      const now = new Date().toISOString()
      const created: StoredTaskAssignment = {
        id: `tassign-${crypto.randomUUID().slice(0, 8)}`,
        taskId: next.taskId,
        volunteerAssignmentId: next.volunteerAssignmentId,
        volunteerId: volAssign.volunteerId,
        assignedById: identity.id,
        status: 'PENDING',
        assignedAt: now,
        completedAt: null,
        version: 1,
        updatedAt: now,
      }
      const nextStore = { ...store, taskAssignments: [...list, created] }
      const record = hydrateAssignment(created, identity, nextStore)
      const result = { record, replayed: false }
      writeOrganization({
        ...nextStore,
        taskAssignmentReceipts: {
          ...store.taskAssignmentReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapTaskAssignmentSaved(result, identity)
    })
  },

  async updateTaskAssignmentStatus(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!input.idempotencyKey?.trim()) throw new AreaError('VALIDATION')
      const payload = JSON.stringify({ kind: 'tassign-status', id: input.id, version: input.version, status: input.status })
      const store = readOrganization()
      const receipt = store.taskAssignmentReceipts?.[input.idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskAssignmentSaved({ ...(receipt.result as { record: TaskAssignmentRecord }), replayed: true }, identity)
      }

      const list = organizationTaskAssignments(store)
      const target = list.find(a => a.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!canUpdateTaskAssignmentStatus(identity, target.volunteerId)) throw new AreaError('FORBIDDEN')
      if (target.version !== input.version) throw new AreaError('CONFLICT')
      const validNext =
        (target.status === 'PENDING' && input.status === 'IN_PROGRESS') ||
        (target.status === 'IN_PROGRESS' && input.status === 'COMPLETED')
      if (!validNext) throw new AreaError('VALIDATION')

      const now = new Date().toISOString()
      const updated: StoredTaskAssignment = {
        ...target,
        status: input.status,
        completedAt: input.status === 'COMPLETED' ? now : target.completedAt,
        version: target.version + 1,
        updatedAt: now,
      }
      const nextStore = { ...store, taskAssignments: list.map(a => (a.id === updated.id ? updated : a)) }
      const record = hydrateAssignment(updated, identity, nextStore)
      const result = { record, replayed: false }
      writeOrganization({
        ...nextStore,
        taskAssignmentReceipts: {
          ...store.taskAssignmentReceipts,
          [input.idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapTaskAssignmentSaved(result, identity)
    })
  },

  async listTaskProgress(taskAssignmentId, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const raw = organizationTaskAssignments(store).find(a => a.id === taskAssignmentId)
    if (!raw) throw new AreaError('NOT_FOUND')
    const assignment = hydrateAssignment(raw, identity, store)
    if (!canSeeAssignment(identity, assignment)) throw new AreaError('FORBIDDEN')
    const names = userMap()
    const submissions = organizationTaskProgress(store)
      .filter(s => s.taskAssignmentId === taskAssignmentId)
      .map(s => hydrateSubmission(s, names))
      .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
    return mapTaskProgress(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        assignment,
        canSubmit: canSubmitTaskProgress(identity, assignment.volunteerId),
        canReview: canReviewTaskProgress(identity, assignment.supervisorId),
        submissions,
      },
      identity,
      taskAssignmentId,
    )
  },

  async submitTaskProgress(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateTaskProgressInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'tprog-submit', ...rest })
      const store = readOrganization()
      const receipt = store.taskProgressReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskProgressSaved({ ...(receipt.result as { submission: TaskProgressSubmissionRecord }), replayed: true }, identity)
      }

      const rawAssign = organizationTaskAssignments(store).find(a => a.id === next.taskAssignmentId)
      if (!rawAssign) throw new AreaError('NOT_FOUND')
      if (!canSubmitTaskProgress(identity, rawAssign.volunteerId)) throw new AreaError('FORBIDDEN')

      const now = new Date().toISOString()
      const id = `tprog-${crypto.randomUUID().slice(0, 8)}`
      const created: StoredTaskProgressSubmission = {
        id,
        taskAssignmentId: next.taskAssignmentId,
        submittedById: identity.id,
        progressPercent: next.progressPercent,
        description: next.description,
        workCompleted: next.workCompleted,
        challenges: next.challenges,
        status: 'SUBMITTED',
        submittedAt: now,
        updatedAt: now,
        evidence: next.evidence
          ? [{
              id: `tprog-ev-${crypto.randomUUID().slice(0, 8)}`,
              submissionId: id,
              originalName: next.evidence.originalName,
              mediaType: next.evidence.mediaType,
              byteSize: next.evidence.byteSize,
              uploadedAt: now,
            }]
          : [],
        reviews: [],
      }
      const list = organizationTaskProgress(store)
      const submission = hydrateSubmission(created, userMap())
      const result = { submission, replayed: false }
      writeOrganization({
        ...store,
        taskProgress: [...list, created],
        taskProgressReceipts: {
          ...store.taskProgressReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id, result },
        },
      })
      return mapTaskProgressSaved(result, identity)
    })
  },

  async reviewTaskProgress(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateReviewTaskProgressInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'tprog-review', ...rest })
      const store = readOrganization()
      const receipt = store.taskProgressReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapTaskProgressSaved({ ...(receipt.result as { submission: TaskProgressSubmissionRecord }), replayed: true }, identity)
      }

      const list = organizationTaskProgress(store)
      const target = list.find(s => s.id === next.submissionId)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.status !== 'SUBMITTED') throw new AreaError('CONFLICT')
      const assignRaw = organizationTaskAssignments(store).find(a => a.id === target.taskAssignmentId)
      if (!assignRaw) throw new AreaError('NOT_FOUND')
      const assignment = hydrateAssignment(assignRaw, identity, store)
      if (!canReviewTaskProgress(identity, assignment.supervisorId)) throw new AreaError('FORBIDDEN')

      const now = new Date().toISOString()
      const updated: StoredTaskProgressSubmission = {
        ...target,
        status: next.decision,
        updatedAt: now,
        reviews: [
          ...target.reviews,
          {
            id: `tprog-rev-${crypto.randomUUID().slice(0, 8)}`,
            submissionId: target.id,
            reviewerId: identity.id,
            decision: next.decision,
            notes: next.notes,
            reviewedAt: now,
          },
        ],
      }
      const submission = hydrateSubmission(updated, userMap())
      const result = { submission, replayed: false }
      writeOrganization({
        ...store,
        taskProgress: list.map(s => (s.id === updated.id ? updated : s)),
        taskProgressReceipts: {
          ...store.taskProgressReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapTaskProgressSaved(result, identity)
    })
  },
}
