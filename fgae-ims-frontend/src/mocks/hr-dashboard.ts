import { authService } from "./auth";
import { canReadHr, HrError } from "../services/contracts/hr-overview";
import type { HrDashboardService } from "../services/contracts/hr-dashboard";

export const hrDashboardService: HrDashboardService = {
  async load(signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new HrError("SESSION_EXPIRED");
    if (!canReadHr(identity)) throw new HrError("FORBIDDEN");
    return {
      identity,
      dashboard: {
        staff: 0,
        volunteers: 0,
        applications: 0,
        projects: 0,
        allowanceRequests: 0,
      },
    };
  },
};
