import type { Identity } from "./auth";
import { HrError, canReadHr } from "./hr-overview";

export interface HrDashboard {
  staff: number;
  volunteers: number;
  applications: number;
  projects: number;
  allowanceRequests: number;
}

export interface HrDashboardSnapshot {
  identity: Identity;
  dashboard: HrDashboard;
}
export interface HrDashboardService {
  load(signal?: AbortSignal): Promise<HrDashboardSnapshot>;
}

export function mapHrDashboard(
  value: unknown,
  identity: Identity,
): HrDashboard {
  if (!canReadHr(identity) || !value || typeof value !== "object")
    throw new HrError("UNAVAILABLE");
  const data = value as Record<string, unknown>;
  const keys = [
    "staff",
    "volunteers",
    "applications",
    "projects",
    "allowanceRequests",
  ] as const;
  if (
    !keys.every(
      (key) => Number.isSafeInteger(data[key]) && Number(data[key]) >= 0,
    )
  )
    throw new HrError("UNAVAILABLE");
  return {
    staff: Number(data.staff),
    volunteers: Number(data.volunteers),
    applications: Number(data.applications),
    projects: Number(data.projects),
    allowanceRequests: Number(data.allowanceRequests),
  };
}
