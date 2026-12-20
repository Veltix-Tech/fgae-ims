import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadPayouts,
  mapPayoutDetail,
  mapPayoutReconciled,
  mapPayouts,
  mapPayoutSaved,
  validatePayoutDisburse,
  type PayoutService,
} from '../contracts/payouts'

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPayouts(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const payoutService: PayoutService = {
  async load(signal) {
    const identity = await guard(signal)
    return mapPayouts(await client.organization('/payouts', 'GET', undefined, signal), identity)
  },
  async detail(id, signal) {
    const identity = await guard(signal)
    return mapPayoutDetail(
      await client.organization(`/payouts/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      identity,
      id,
    )
  },
  async disburse(input, signal) {
    const identity = await guard(signal)
    const next = validatePayoutDisburse(input)
    return mapPayoutSaved(
      await client.organization(`/payouts/${encodeURIComponent(next.id)}/disburse`, 'POST', next, signal),
      identity,
      next.id,
    )
  },
  async reconcile(id, signal) {
    const identity = await guard(signal)
    return mapPayoutReconciled(
      await client.organization(`/payouts/${encodeURIComponent(id)}/reconcile`, 'POST', { idempotencyKey: crypto.randomUUID() }, signal),
      identity,
      id,
    )
  },
}
