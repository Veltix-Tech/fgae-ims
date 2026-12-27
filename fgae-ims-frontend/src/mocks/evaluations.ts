import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationAssignments,
  organizationBranches,
  organizationEvaluations,
  organizationProjects,
  organizationTaskAssignments,
  organizationTaskProgress,
  organizationTasks,
  organizationTaskSupervisors,
  readOrganization,
  sampleDepartments,
  writeOrganization,
  type StoredPerformanceEvaluation,
  type StoredTaskAssignment,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import type { Identity } from '../services/contracts/auth'
import {
  canConfirmEvaluation,
  canReadAllEvaluations,
  canReadEvaluations,
  canReadMyTaskProgress,
  canSubmitEvaluation,
  mapEvaluationContext,
  mapEvaluationDetail,
  mapEvaluations,
  mapEvaluationSaved,
  mapMyTaskProgress,
  validateReviewEvaluationInput,
  validateSubmitEvaluationInput,
  type EvaluationRecord,
  type EvaluationService,
  type MyProgressItem,
} from '../services/contracts/evaluations'
import { canUpdateTaskAssignmentStatus, type TaskAssignmentRecord } from '../services/contracts/task-workflow'

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

function hydrateAssignment(a: StoredTaskAssignment, identity: Identity, store = readOrganization()): TaskAssignmentRecord {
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

function hydrateEvaluation(e: StoredPerformanceEvaluation, identity: Identity, store = readOrganization()): EvaluationRecord | null {
  const rawAssign = organizationTaskAssignments(store).find(a => a.id === e.taskAssignmentId)
  if (!rawAssign) return null
  const assign = hydrateAssignment(rawAssign, identity, store)
  const names = userMap()
  const versions = [...e.versions]
    .sort((a, b) => b.version - a.version)
    .map(v => ({ ...v, createdByName: names.get(v.createdById) ?? v.createdById }))
  const latest = versions[0]!
  const reviews = [...e.reviews]
    .sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt))
    .map(r => ({ ...r, reviewerName: names.get(r.reviewerId) ?? r.reviewerId }))
  return {
    id: e.id,
    taskAssignmentId: e.taskAssignmentId,
    taskTitle: assign.taskTitle,
    projectId: assign.projectId,
    projectName: assign.projectName,
    departmentName: assign.departmentName,
    volunteerId: assign.volunteerId,
    volunteerName: assign.volunteerName,
    supervisorId: assign.supervisorId,
    supervisorName: assign.supervisorName,
    status: e.status,
    currentVersion: e.currentVersion,
    overallRating: latest.overallRating,
    feedback: latest.feedback,
    strengths: latest.strengths,
    areasForImprovement: latest.areasForImprovement,
    confirmedByName: e.confirmedById ? names.get(e.confirmedById) ?? e.confirmedById : null,
    confirmedAt: e.confirmedAt,
    submittedAt: latest.submittedAt,
    updatedAt: e.updatedAt,
    versions,
    reviews,
  }
}

async function guardMyProgress(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadMyTaskProgress(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardEval(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadEvaluations(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const evaluationService: EvaluationService = {
  async listMyProgress(signal) {
    const identity = await guardMyProgress(signal)
    const store = readOrganization()
    const names = userMap()
    const assignMap = new Map(organizationTaskAssignments(store).map(a => [a.id, a]))
    const taskMap = new Map(organizationTasks(store).map(t => [t.id, t]))
    const projectMap = new Map(organizationProjects(store).map(p => [p.id, p]))
    const deptMap = new Map(sampleDepartments.map(d => [d.id, d.name]))

    const submissions: MyProgressItem[] = organizationTaskProgress(store)
      .filter(s => isGlobalAdmin(identity) || s.submittedById === identity.id)
      .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
      .map(s => {
        const assign = assignMap.get(s.taskAssignmentId)
        const task = assign ? taskMap.get(assign.taskId) : undefined
        const project = task ? projectMap.get(task.projectId) : undefined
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
          taskTitle: task?.title ?? s.taskAssignmentId,
          projectName: project?.name ?? task?.projectId ?? '',
          departmentName: task ? deptMap.get(task.departmentId) ?? task.departmentId : '',
          assignmentStatus: assign?.status ?? 'PENDING',
        }
      })

    return mapMyTaskProgress(
      { ownerId: identity.id, complete: true, generatedAt: new Date().toISOString(), submissions },
      identity,
    )
  },

  async listEvaluations(signal) {
    const identity = await guardEval(signal)
    const store = readOrganization()
    const isOwnOnly = !canReadAllEvaluations(identity)
    const records = organizationEvaluations(store)
      .flatMap(e => {
        const h = hydrateEvaluation(e, identity, store)
        if (!h) return []
        if (isGlobalAdmin(identity)) return [h]
        if (isOwnOnly) return h.volunteerId === identity.id ? [h] : []
        if (identity.grants.some(g => g.role === 'AREA_MANAGER')) return [h]
        if (identity.grants.some(g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || g.scope.id === h.projectId))) return [h]
        if (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR') && (!h.supervisorId || h.supervisorId === identity.id)) return [h]
        return []
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

    return mapEvaluations(
      { ownerId: identity.id, complete: true, generatedAt: new Date().toISOString(), isOwnOnly, records },
      identity,
    )
  },

  async getAssignmentEvaluationContext(taskAssignmentId, signal) {
    const identity = await guardEval(signal)
    const store = readOrganization()
    const rawAssign = organizationTaskAssignments(store).find(a => a.id === taskAssignmentId)
    if (!rawAssign) throw new AreaError('NOT_FOUND')
    const assignment = hydrateAssignment(rawAssign, identity, store)
    const canSee =
      isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'AREA_MANAGER') ||
      identity.grants.some(g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || g.scope.id === assignment.projectId)) ||
      (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR') && (!assignment.supervisorId || assignment.supervisorId === identity.id)) ||
      assignment.volunteerId === identity.id
    if (!canSee) throw new AreaError('FORBIDDEN')

    const existing = organizationEvaluations(store).find(e => e.taskAssignmentId === taskAssignmentId)
    const evaluation = existing ? hydrateEvaluation(existing, identity, store) : null
    const canSubmit = canSubmitEvaluation(identity, assignment.supervisorId) && (!evaluation || evaluation.status === 'RETURNED_FOR_REVISION')
    return mapEvaluationContext(
      { ownerId: identity.id, complete: true, generatedAt: new Date().toISOString(), assignment, canSubmit, evaluation },
      identity,
      taskAssignmentId,
    )
  },

  async submitEvaluation(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardEval(signal)
      const next = validateSubmitEvaluationInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'eval-submit', ...rest })
      const store = readOrganization()
      const receipt = store.evaluationReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapEvaluationSaved({ ...(receipt.result as { evaluation: EvaluationRecord }), replayed: true }, identity)
      }

      const rawAssign = organizationTaskAssignments(store).find(a => a.id === next.taskAssignmentId)
      if (!rawAssign) throw new AreaError('NOT_FOUND')
      const assignment = hydrateAssignment(rawAssign, identity, store)
      if (!canSubmitEvaluation(identity, assignment.supervisorId)) throw new AreaError('FORBIDDEN')

      const list = organizationEvaluations(store)
      const existing = list.find(e => e.taskAssignmentId === next.taskAssignmentId)
      if (existing && existing.status !== 'RETURNED_FOR_REVISION') {
        throw new AreaError('CONFLICT')
      }

      const now = new Date().toISOString()
      let saved: StoredPerformanceEvaluation
      if (existing) {
        const nextVer = existing.currentVersion + 1
        saved = {
          ...existing,
          status: 'PENDING_CONFIRMATION',
          currentVersion: nextVer,
          updatedAt: now,
          versions: [
            ...existing.versions,
            {
              id: `eval-v-${crypto.randomUUID().slice(0, 8)}`,
              evaluationId: existing.id,
              version: nextVer,
              overallRating: next.overallRating,
              feedback: next.feedback,
              strengths: next.strengths,
              areasForImprovement: next.areasForImprovement,
              createdById: identity.id,
              submittedAt: now,
            },
          ],
        }
      } else {
        const id = `eval-${crypto.randomUUID().slice(0, 8)}`
        saved = {
          id,
          taskAssignmentId: next.taskAssignmentId,
          status: 'PENDING_CONFIRMATION',
          currentVersion: 1,
          confirmedById: null,
          confirmedAt: null,
          createdAt: now,
          updatedAt: now,
          versions: [
            {
              id: `eval-v-${crypto.randomUUID().slice(0, 8)}`,
              evaluationId: id,
              version: 1,
              overallRating: next.overallRating,
              feedback: next.feedback,
              strengths: next.strengths,
              areasForImprovement: next.areasForImprovement,
              createdById: identity.id,
              submittedAt: now,
            },
          ],
          reviews: [],
        }
      }

      const nextList = existing ? list.map(e => (e.id === saved.id ? saved : e)) : [...list, saved]
      const evaluation = hydrateEvaluation(saved, identity, { ...store, evaluations: nextList })!
      const result = { evaluation, replayed: false }
      writeOrganization({
        ...store,
        evaluations: nextList,
        evaluationReceipts: {
          ...store.evaluationReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: saved.id, result },
        },
      })
      return mapEvaluationSaved(result, identity)
    })
  },

  async getEvaluationDetail(evaluationId, signal) {
    const identity = await guardEval(signal)
    const store = readOrganization()
    const raw = organizationEvaluations(store).find(e => e.id === evaluationId)
    if (!raw) throw new AreaError('NOT_FOUND')
    const evaluation = hydrateEvaluation(raw, identity, store)
    if (!evaluation) throw new AreaError('NOT_FOUND')
    const canSee =
      isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'AREA_MANAGER') ||
      identity.grants.some(g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || g.scope.id === evaluation.projectId)) ||
      (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR') && (!evaluation.supervisorId || evaluation.supervisorId === identity.id)) ||
      evaluation.volunteerId === identity.id
    if (!canSee) throw new AreaError('FORBIDDEN')
    return mapEvaluationDetail(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        evaluation,
        canConfirm: canConfirmEvaluation(identity, evaluation.projectId) && evaluation.status === 'PENDING_CONFIRMATION',
      },
      identity,
      evaluationId,
    )
  },

  async reviewEvaluation(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardEval(signal)
      const next = validateReviewEvaluationInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'eval-review', ...rest })
      const store = readOrganization()
      const receipt = store.evaluationReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapEvaluationSaved({ ...(receipt.result as { evaluation: EvaluationRecord }), replayed: true }, identity)
      }

      const list = organizationEvaluations(store)
      const target = list.find(e => e.id === next.evaluationId)
      if (!target) throw new AreaError('NOT_FOUND')
      const hydrated = hydrateEvaluation(target, identity, store)
      if (!hydrated) throw new AreaError('NOT_FOUND')
      if (!canConfirmEvaluation(identity, hydrated.projectId)) throw new AreaError('FORBIDDEN')
      if (target.status !== 'PENDING_CONFIRMATION') throw new AreaError('CONFLICT')

      const latestVer = [...target.versions].sort((a, b) => b.version - a.version)[0]!
      const now = new Date().toISOString()
      const updated: StoredPerformanceEvaluation = {
        ...target,
        status: next.decision,
        confirmedById: next.decision === 'CONFIRMED' ? identity.id : target.confirmedById,
        confirmedAt: next.decision === 'CONFIRMED' ? now : target.confirmedAt,
        updatedAt: now,
        reviews: [
          ...target.reviews,
          {
            id: `eval-rev-${crypto.randomUUID().slice(0, 8)}`,
            evaluationId: target.id,
            versionId: latestVer.id,
            reviewerId: identity.id,
            decision: next.decision,
            notes: next.notes,
            reviewedAt: now,
          },
        ],
      }
      const nextList = list.map(e => (e.id === updated.id ? updated : e))
      const evaluation = hydrateEvaluation(updated, identity, { ...store, evaluations: nextList })!
      const result = { evaluation, replayed: false }
      writeOrganization({
        ...store,
        evaluations: nextList,
        evaluationReceipts: {
          ...store.evaluationReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapEvaluationSaved(result, identity)
    })
  },
}
