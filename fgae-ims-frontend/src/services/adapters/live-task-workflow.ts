import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canAssignVolunteersToTask,
  canReadTaskWorkflow,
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
  type TaskWorkflowService,
} from '../contracts/task-workflow'

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadTaskWorkflow(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const taskWorkflowService: TaskWorkflowService = {
  async listTaskSupervisors(taskId, signal) {
    const identity = await guard(signal)
    return mapTaskSupervisorHistory(
      await client.organization(`/api/v1/tasks/${encodeURIComponent(taskId)}/supervisor-assignments`, 'GET', undefined, signal),
      identity,
      taskId,
    )
  },
  async assignTaskSupervisor(input, signal) {
    const identity = await guard(signal)
    const next = validateAssignSupervisorInput(input)
    return mapTaskSupervisorSaved(
      await client.organization(
        `/api/v1/tasks/${encodeURIComponent(next.taskId)}/supervisor-assignments`,
        'POST',
        next,
        signal,
      ),
      identity,
    )
  },
  async listTaskAssignments(filters, signal) {
    const identity = await guard(signal)
    const params = new URLSearchParams()
    if (filters?.status) params.set('status', filters.status)
    if (filters?.taskId) params.set('taskId', filters.taskId)
    const suffix = params.toString() ? `?${params}` : ''
    return mapTaskAssignments(
      await client.organization(`/api/v1/task-assignments${suffix}`, 'GET', undefined, signal),
      identity,
    )
  },
  async createTaskAssignment(input, signal) {
    const identity = await guard(signal)
    if (!canAssignVolunteersToTask(identity)) throw new AreaError('FORBIDDEN')
    const next = validateCreateTaskAssignmentInput(input)
    return mapTaskAssignmentSaved(
      await client.organization('/api/v1/task-assignments', 'POST', next, signal),
      identity,
    )
  },
  async updateTaskAssignmentStatus(input, signal) {
    const identity = await guard(signal)
    return mapTaskAssignmentSaved(
      await client.organization(
        `/api/v1/task-assignments/${encodeURIComponent(input.id)}/status`,
        'PATCH',
        input,
        signal,
      ),
      identity,
    )
  },
  async listTaskProgress(taskAssignmentId, signal) {
    const identity = await guard(signal)
    return mapTaskProgress(
      await client.organization(`/api/v1/task-assignments/${encodeURIComponent(taskAssignmentId)}/progress`, 'GET', undefined, signal),
      identity,
      taskAssignmentId,
    )
  },
  async submitTaskProgress(input, signal) {
    const identity = await guard(signal)
    const next = validateTaskProgressInput(input)
    return mapTaskProgressSaved(
      await client.organization(
        `/api/v1/task-assignments/${encodeURIComponent(next.taskAssignmentId)}/progress`,
        'POST',
        next,
        signal,
      ),
      identity,
    )
  },
  async reviewTaskProgress(input, signal) {
    const identity = await guard(signal)
    const next = validateReviewTaskProgressInput(input)
    return mapTaskProgressSaved(
      await client.organization(
        `/api/v1/task-progress/${encodeURIComponent(next.submissionId)}/review`,
        'POST',
        next,
        signal,
      ),
      identity,
    )
  },
}
