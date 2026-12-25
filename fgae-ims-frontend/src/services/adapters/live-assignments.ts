import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadAssignments,
  canScheduleAssignments,
  mapAssignmentCreated,
  mapAssignmentDetail,
  mapAssignmentImpact,
  mapAssignments,
  mapAssignmentUpdated,
  validateAssignmentEdit,
  validateAssignmentInput,
  type AssignmentService,
} from '../contracts/assignments'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAssignments(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const assignmentService: AssignmentService = {
  async load(signal) {
    const i = await guard(signal)
    return mapAssignments(await client.organization('/assignments', 'GET', undefined, signal), i)
  },
  async detail(id, signal) {
    const i = await guard(signal)
    return mapAssignmentDetail(await client.organization(`/assignments/${encodeURIComponent(id)}`, 'GET', undefined, signal), i, id)
  },
  async impact(id, signal) {
    const i = await guard(signal)
    if (!canScheduleAssignments(i)) throw new AreaError('FORBIDDEN')
    return mapAssignmentImpact(await client.organization(`/assignments/${encodeURIComponent(id)}/impact`, 'GET', undefined, signal), i, id)
  },
  async create(input, signal) {
    const i = await guard(signal)
    if (!canScheduleAssignments(i)) throw new AreaError('FORBIDDEN')
    const next = validateAssignmentInput(input)
    return mapAssignmentCreated(await client.organization('/assignments', 'POST', next, signal), i, next)
  },
  async update(input, signal) {
    const i = await guard(signal)
    if (!canScheduleAssignments(i)) throw new AreaError('FORBIDDEN')
    const next = validateAssignmentEdit(input)
    return mapAssignmentUpdated(
      await client.organization(`/assignments/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      i,
      next,
    )
  },
}
