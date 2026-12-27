import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canInitiatePayment,
  canReadPayments,
  mapPaymentDetail,
  mapPaymentInitiated,
  mapPayments,
  mapPaymentSummary,
  mapPaymentVerified,
  validatePaymentCreate,
  type PaymentService,
} from '../contracts/payments'

async function guardRead(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPayments(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardInit(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canInitiatePayment(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const paymentService: PaymentService = {
  async load(signal) {
    const identity = await guardRead(signal)
    return mapPayments(await client.organization('/payments', 'GET', undefined, signal), identity)
  },
  async summary(signal) {
    const identity = await guardInit(signal)
    return mapPaymentSummary(await client.organization('/payments/summary', 'GET', undefined, signal), identity)
  },
  async detail(id, signal) {
    const identity = await guardRead(signal)
    return mapPaymentDetail(
      await client.organization(`/payments/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      identity,
      id,
    )
  },
  async initiate(input, signal) {
    const identity = await guardInit(signal)
    const next = validatePaymentCreate(input)
    return mapPaymentInitiated(
      await client.organization('/payments', 'POST', next, signal),
      identity,
    )
  },
  async verify(id, signal) {
    const identity = await guardRead(signal)
    return mapPaymentVerified(
      await client.organization(`/payments/${encodeURIComponent(id)}/verify`, 'POST', { idempotencyKey: crypto.randomUUID() }, signal),
      identity,
      id,
    )
  },
}
