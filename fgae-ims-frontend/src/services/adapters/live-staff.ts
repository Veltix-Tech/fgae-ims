import { authService, client } from "./live-auth";
import { canReadHr, HrError } from "../contracts/hr-overview";
import {
  mapStaffCreated,
  mapStaffDetail,
  mapStaffSnapshot,
  normalizeStaffCreate,
  type StaffService,
} from "../contracts/staff";

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal);
  if (!identity) throw new HrError("SESSION_EXPIRED");
  if (!canReadHr(identity)) throw new HrError("FORBIDDEN");
  return identity;
}

export const staffService: StaffService = {
  async load(input = {}, signal) {
    const identity = await guard(signal);
    const query = new URLSearchParams();
    if (input.page) query.set("page", String(input.page));
    if (input.limit) query.set("limit", String(input.limit));
    if (input.search?.trim()) query.set("search", input.search.trim());
    return mapStaffSnapshot(
      await client.hrStaff(
        `/staff${query.size ? `?${query}` : ""}`,
        "GET",
        undefined,
        signal,
      ),
      identity,
    );
  },
  async detail(id, signal) {
    const identity = await guard(signal);
    return mapStaffDetail(
      await client.hrStaff(
        `/staff/${encodeURIComponent(id)}`,
        "GET",
        undefined,
        signal,
      ),
      identity,
    );
  },
  async create(input, signal) {
    const identity = await guard(signal);
    return mapStaffCreated(
      await client.hrStaff(
        "/staff",
        "POST",
        normalizeStaffCreate(input),
        signal,
      ),
      identity,
    );
  },
};
