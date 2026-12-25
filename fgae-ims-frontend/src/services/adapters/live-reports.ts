import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadReports,
  mapReports,
  normalizeReportFilters,
  reportQueryString,
  type ReportService,
} from '../contracts/reports'

export const reportService: ReportService = {
  async load(filters, signal) {
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadReports(identity)) throw new AreaError('FORBIDDEN')
    const normalized = normalizeReportFilters(filters)
    return mapReports(
      await client.organization(`/reports${reportQueryString(normalized)}`, 'GET', undefined, signal),
      identity,
    )
  },
}
