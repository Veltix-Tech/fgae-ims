import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canCreateActivity,
  canReadActivities,
  mapActivities,
  mapActivityCreated,
  validateActivityInput,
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
  async create(input, signal) {
    const i = await guard(signal)
    if (!canCreateActivity(i)) throw new AreaError('FORBIDDEN')
    const next = validateActivityInput(input)
    return mapActivityCreated(await client.organization('/activities', 'POST', next, signal), i, next)
  },
}
