import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canAllocateAreaId,
  canCreateActivity,
  canEditActivity,
  canReadActivities,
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
  type ActivityService,
} from '../contracts/activities'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadActivities(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const activityService: ActivityService = {
  async load(signal) {
    const i = await guard(signal)
    return mapActivities(await client.organization('/activities', 'GET', undefined, signal), i)
  },
  async branchProgress(signal) {
    const i = await guard(signal)
    return mapBranchProgress(await client.organization('/branch-progress', 'GET', undefined, signal), i)
  },
  async detail(id, signal) {
    const i = await guard(signal)
    return mapActivityDetail(await client.organization(`/activities/${encodeURIComponent(id)}`, 'GET', undefined, signal), i, id)
  },
  async impact(id, signal) {
    const i = await guard(signal)
    return mapActivityImpact(await client.organization(`/activities/${encodeURIComponent(id)}/impact`, 'GET', undefined, signal), i, id)
  },
  async create(input, signal) {
    const i = await guard(signal)
    if (!canCreateActivity(i)) throw new AreaError('FORBIDDEN')
    const next = validateActivityInput(input)
    return mapActivityCreated(await client.organization('/activities', 'POST', next, signal), i, next)
  },
  async update(input, signal) {
    const i = await guard(signal)
    if (!canEditActivity(i)) throw new AreaError('FORBIDDEN')
    const next = validateActivityEdit(input)
    return mapActivityUpdated(await client.organization(`/activities/${encodeURIComponent(next.id)}`, 'PUT', next, signal), i, next)
  },
  async allocate(input, signal) {
    const i = await guard(signal)
    const next = validateBranchAllocation(input)
    if (!canAllocateAreaId(i, next.areaId)) throw new AreaError('FORBIDDEN')
    return mapBranchAllocated(await client.organization(`/activities/${encodeURIComponent(next.activityId)}/allocate`, 'PUT', next, signal), i, next)
  },
}
