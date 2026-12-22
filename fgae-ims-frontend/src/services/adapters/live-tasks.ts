import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadProjectTasks,
  canReadSupervisedTasks,
  canWriteProjectTasks,
  mapEligibleVolunteers,
  mapProjectTasks,
  mapSupervisedTasks,
  mapTaskSaved,
  validateProjectTaskInput,
  type TaskService,
} from '../contracts/tasks'

async function guardRead(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadProjectTasks(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardSupervised(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadSupervisedTasks(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const taskService: TaskService = {
  async listProjectTasks(projectId, signal) {
    const identity = await guardRead(signal)
    return mapProjectTasks(
      await client.organization(`/api/v1/projects/${encodeURIComponent(projectId)}/tasks`, 'GET', undefined, signal),
      identity,
      projectId,
    )
  },
  async createTask(input, signal) {
    const identity = await guardRead(signal)
    if (!canWriteProjectTasks(identity, input.projectId)) throw new AreaError('FORBIDDEN')
    const next = validateProjectTaskInput(input)
    return mapTaskSaved(
      await client.organization(`/api/v1/projects/${encodeURIComponent(next.projectId)}/tasks`, 'POST', next, signal),
      identity,
    )
  },
  async updateTask(input, signal) {
    const identity = await guardRead(signal)
    if (!canWriteProjectTasks(identity, input.projectId)) throw new AreaError('FORBIDDEN')
    const next = validateProjectTaskInput(input)
    return mapTaskSaved(
      await client.organization(`/api/v1/projects/${encodeURIComponent(next.projectId)}/tasks/${encodeURIComponent(input.taskId)}`, 'PATCH', next, signal),
      identity,
    )
  },
  async listSupervisedTasks(signal) {
    const identity = await guardSupervised(signal)
    return mapSupervisedTasks(
      await client.organization('/api/v1/tasks/supervised', 'GET', undefined, signal),
      identity,
    )
  },
  async listEligibleVolunteers(taskId, signal) {
    const identity = await guardSupervised(signal)
    return mapEligibleVolunteers(
      await client.organization(`/api/v1/tasks/${encodeURIComponent(taskId)}/eligible-volunteers`, 'GET', undefined, signal),
      identity,
      taskId,
    )
  },
}
