import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  auditQueryString,
  canReadAudit,
  mapAudit,
  normalizeAuditFilters,
  type AuditService,
} from '../contracts/audit'

export const auditService: AuditService = {
  async load(filters, signal) {
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadAudit(identity)) throw new AreaError('FORBIDDEN')
    const normalized = normalizeAuditFilters(filters)
    return mapAudit(
      await client.organization(`/audit${auditQueryString(normalized)}`, 'GET', undefined, signal),
      identity,
    )
  },
}
