import { authService, client } from "./live-auth";
import { canReadHr, HrError } from "../contracts/hr-overview";
import {
  mapHrDashboard,
  type HrDashboardService,
} from "../contracts/hr-dashboard";

export const hrDashboardService: HrDashboardService = {
  async load(signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new HrError("SESSION_EXPIRED");
    if (!canReadHr(identity)) throw new HrError("FORBIDDEN");
    return {
      identity,
      dashboard: mapHrDashboard(await client.hrOverview(signal), identity),
    };
  },
};
