import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadNotifications,
  mapNotificationRead,
  mapNotifications,
  type NotificationService,
} from '../contracts/notifications'

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadNotifications(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const notificationService: NotificationService = {
  async load(signal) {
    const identity = await guard(signal)
    return mapNotifications(await client.organization('/notifications', 'GET', undefined, signal), identity)
  },
  async markRead(id, signal) {
    const identity = await guard(signal)
    return mapNotificationRead(
      await client.organization(`/notifications/${encodeURIComponent(id)}/read`, 'POST', { idempotencyKey: crypto.randomUUID() }, signal),
      identity,
    )
  },
  async markAllRead(signal) {
    const identity = await guard(signal)
    return mapNotificationRead(
      await client.organization('/notifications/read-all', 'POST', { idempotencyKey: crypto.randomUUID() }, signal),
      identity,
    )
  },
}
