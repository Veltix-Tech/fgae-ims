import { authService, client } from "./live-auth";
import { canReadHr, HrError } from "../contracts/hr-overview";
import {
  mapStaffCreated,
  mapStaffDetail,
  mapStaffSnapshot,
  normalizeStaffCreate,
  type StaffCreateOptions,
  type StaffImportConfirm,
  type StaffImportPreview,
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
  async options(signal) {
    await guard(signal);
    const organizationsRaw = await client.organizationRaw("/organizations", "GET", undefined, signal).catch(() => []);
    const areasRaw = await client.organizationRaw("/areas", "GET", undefined, signal).catch(() => []);
    const branchesRaw = await client.organizationRaw("/branches", "GET", undefined, signal).catch(() => []);
    const organizations = Array.isArray(organizationsRaw)
      ? organizationsRaw.flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const item = row as Record<string, unknown>;
          return typeof item.id === "string" && typeof item.name === "string"
            ? [{ id: item.id, name: item.name }]
            : [];
        })
      : [];
    const areas = Array.isArray(areasRaw)
      ? areasRaw.flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const item = row as Record<string, unknown>;
          const organization = item.organization as Record<string, unknown> | undefined;
          return typeof item.id === "string" &&
            typeof item.name === "string" &&
            typeof organization?.id === "string"
            ? [{ id: item.id, name: item.name, organizationId: organization.id }]
            : [];
        })
      : [];
    const branches = Array.isArray(branchesRaw)
      ? branchesRaw.flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const item = row as Record<string, unknown>;
          const area = item.area as Record<string, unknown> | undefined;
          const organization = area?.organization as Record<string, unknown> | undefined;
          return typeof item.id === "string" &&
            typeof item.name === "string" &&
            typeof item.areaId === "string"
            ? [{
                id: item.id,
                name: item.name,
                areaId: item.areaId,
                organizationId:
                  typeof organization?.id === "string"
                    ? organization.id
                    : typeof area?.organizationId === "string"
                      ? area.organizationId
                      : "",
              }]
            : [];
        }).filter((item) => item.organizationId)
      : [];
    if (organizations.length === 0) {
      const byId = new Map<string, string>();
      for (const row of Array.isArray(areasRaw) ? areasRaw : []) {
        if (!row || typeof row !== "object") continue;
        const item = row as Record<string, unknown>;
        const organization = item.organization as Record<string, unknown> | undefined;
        if (typeof organization?.id === "string")
          byId.set(
            organization.id,
            typeof organization.name === "string" ? organization.name : organization.id,
          );
      }
      for (const [id, name] of byId) organizations.push({ id, name });
    }
    return { organizations, areas, branches } satisfies StaffCreateOptions;
  },
  async importPreview(file, signal) {
    await guard(signal);
    return await client.hrStaffExcelPreview(file, signal) as unknown as StaffImportPreview;
  },
  async importConfirm(rows, signal) {
    await guard(signal);
    return await client.hrStaffExcelConfirm(rows, signal) as unknown as StaffImportConfirm;
  },
  async downloadImportTemplate(signal) {
    await guard(signal);
    return client.hrStaffExcel("/hr/staff/import/template", signal);
  },
  async exportRecords(ids, signal) {
    await guard(signal);
    const suffix = ids?.length ? `?ids=${encodeURIComponent(ids.join(","))}` : "";
    return client.hrStaffExcel(`/hr/export/staff${suffix}`, signal);
  },
};
