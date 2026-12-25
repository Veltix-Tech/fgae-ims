import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canCreateAllowance,
  canReadAllowances,
  mapAllowanceDetail,
  mapAllowanceOptions,
  mapAllowances,
  mapAllowanceSaved,
  validateAllowanceCreate,
  validateAllowanceDecision,
  validateAllowanceEdit,
  type AllowanceService,
} from '../contracts/allowances'

async function guardRead(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAllowances(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardCreate(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canCreateAllowance(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const allowanceService: AllowanceService = {
  async load(signal) {
    const identity = await guardRead(signal)
    return mapAllowances(await client.organization('/allowances', 'GET', undefined, signal), identity)
  },
  async options(signal) {
    const identity = await guardCreate(signal)
    return mapAllowanceOptions(await client.organization('/allowances/options', 'GET', undefined, signal), identity)
  },
  async detail(id, signal) {
    const identity = await guardRead(signal)
    return mapAllowanceDetail(
      await client.organization(`/allowances/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      identity,
      id,
    )
  },
  async create(input, signal) {
    const identity = await guardCreate(signal)
    const next = validateAllowanceCreate(input)
    return mapAllowanceSaved(
      await client.organization('/allowances', 'POST', next, signal),
      identity,
      {},
    )
  },
  async update(input, signal) {
    const identity = await guardCreate(signal)
    const next = validateAllowanceEdit(input)
    return mapAllowanceSaved(
      await client.organization(`/allowances/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      identity,
      { id: next.id, version: next.version },
    )
  },
  async decide(input, signal) {
    const identity = await guardRead(signal)
    const next = validateAllowanceDecision(input)
    return mapAllowanceSaved(
      await client.organization(`/allowances/${encodeURIComponent(next.id)}/decision`, 'PATCH', next, signal),
      identity,
      { id: next.id, version: next.version },
    )
  },
}
