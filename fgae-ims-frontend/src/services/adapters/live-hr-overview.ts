import { authService, client } from './live-auth'
import { canReadHr, HrError, type HrOverviewService } from '../contracts/hr-overview'
import { mapHrDashboard } from '../contracts/hr-dashboard'
export const hrOverviewService: HrOverviewService = {
  async load(signal) {
    const identity = await authService.restore(signal)
    if (!identity) throw new HrError('SESSION_EXPIRED')
    if (!canReadHr(identity)) throw new HrError('FORBIDDEN')
    const dashboard = mapHrDashboard(await client.hrOverview(signal), identity)
    return {
      identity,
      overview: {
        kind: 'dashboard',
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        branches: [],
        counts: { total: 0, active: 0, onLeave: 0, ended: 0, needsContact: 0, needsJob: 0 },
        recent: [],
        ...dashboard,
      },
    }
  },
}
