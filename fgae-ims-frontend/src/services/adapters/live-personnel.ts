import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadPersonnel,
  mapPersonnel,
  mapPersonnelDetail,
  mapPersonnelUpdated,
  validatePersonnelEdit,
  type PersonnelService,
} from '../contracts/personnel'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPersonnel(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const personnelService: PersonnelService = {
  async load(signal) {
    const i = await guard(signal)
    return mapPersonnel(await client.organization('/personnel', 'GET', undefined, signal), i)
  },
  async detail(id, signal) {
    const i = await guard(signal)
    return mapPersonnelDetail(
      await client.organization(`/personnel/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      i,
      id,
    )
  },
  async update(input, signal) {
    const i = await guard(signal)
    const next = validatePersonnelEdit(input)
    return mapPersonnelUpdated(
      await client.organization(`/personnel/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      i,
      next,
    )
  },
}
