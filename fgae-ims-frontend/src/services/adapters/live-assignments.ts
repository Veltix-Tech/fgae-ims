import { authService, client } from "./live-auth";
import { AreaError } from "../contracts/areas";
import {
  canReadAssignments,
  canScheduleAssignments,
  mapAssignmentDetail,
  mapAssignmentList,
  validateAssignmentCreate,
  validateAssignmentUpdate,
  type AssignmentOptions,
  type AssignmentService,
} from "../contracts/assignments";

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal);
  if (!identity) throw new AreaError("SESSION_EXPIRED");
  if (!canReadAssignments(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

async function requireWrite(signal?: AbortSignal) {
  const identity = await guard(signal);
  if (!canScheduleAssignments(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

async function readPage(
  identity: Awaited<ReturnType<typeof guard>>,
  page = 1,
  limit = 100,
  signal?: AbortSignal,
) {
  const response = await client.organizationWithMetadata(
    `/api/volunteer-assignments?page=${page}&limit=${limit}`,
    "GET",
    undefined,
    signal,
  );
  return mapAssignmentList(response.data, identity, response.metadata);
}

function projectOptions(value: unknown) {
  const data = value as { projects?: unknown };
  if (!Array.isArray(data?.projects)) return [];
  return data.projects.flatMap((project) => {
    if (!project || typeof project !== "object") return [];
    const row = project as Record<string, unknown>;
    const status = String(row.status ?? "");
    return typeof row.id === "string" &&
      typeof row.name === "string" &&
      ["APPROVED", "ACTIVE"].includes(status)
      ? [{
          id: row.id,
          name: row.name,
          status,
          ...(typeof row.areaId === "string" ? { areaId: row.areaId } : {}),
        }]
      : [];
  });
}

function branchOptions(value: unknown) {
  const rows = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { branches?: unknown }).branches)
      ? (value as { branches: unknown[] }).branches
      : [];
  return rows.flatMap((branch) => {
    if (!branch || typeof branch !== "object") return [];
    const row = branch as Record<string, unknown>;
    const area = row.area as Record<string, unknown> | undefined;
    const areaId =
      typeof row.areaId === "string"
        ? row.areaId
        : typeof area?.id === "string"
          ? area.id
          : null;
    return typeof row.id === "string" &&
      typeof row.name === "string" &&
      typeof areaId === "string"
      ? [
          {
            id: row.id,
            areaId,
            name: row.name,
            state:
              row.status === "ARCHIVED"
                ? ("ARCHIVED" as const)
                : ("ACTIVE" as const),
          },
        ]
      : [];
  });
}

function volunteerOptions(value: unknown) {
  const data = value as { profiles?: unknown };
  if (!Array.isArray(data?.profiles)) return [];
  return data.profiles.flatMap((profile) => {
    if (!profile || typeof profile !== "object") return [];
    const row = profile as Record<string, unknown>;
    const person = row.person as Record<string, unknown> | undefined;
    const application = row.application as Record<string, unknown> | undefined;
    const branch = application?.preferredBranch as
      | Record<string, unknown>
      | undefined;
    const name = [person?.firstName, person?.lastName]
      .filter((item) => typeof item === "string" && item)
      .join(" ");
    return typeof row.id === "string" && name
      ? [
          {
            id: row.id,
            name,
            branchId: typeof branch?.id === "string" ? branch.id : null,
            state: "ACTIVE" as const,
          },
        ]
      : [];
  });
}

function facilityOptions(value: unknown) {
  const data = value as { facilities?: unknown };
  if (!Array.isArray(data?.facilities)) return [];
  return data.facilities.flatMap((facility) => {
    if (!facility || typeof facility !== "object") return [];
    const row = facility as Record<string, unknown>;
    return typeof row.id === "string" &&
      typeof row.branchId === "string" &&
      typeof row.name === "string"
      ? [
          {
            id: row.id,
            branchId: row.branchId,
            name: row.name,
            state: "ACTIVE" as const,
          },
        ]
      : [];
  });
}

function supervisorOptions(value: unknown) {
  const data = value as { supervisors?: unknown };
  if (!Array.isArray(data?.supervisors)) return [];
  return data.supervisors.flatMap((supervisor) => {
    if (!supervisor || typeof supervisor !== "object") return [];
    const row = supervisor as Record<string, unknown>;
    const branchIds = Array.isArray(row.branchIds)
      ? row.branchIds.filter((id): id is string => typeof id === "string")
      : [];
    const areaIds = Array.isArray(row.areaIds)
      ? row.areaIds.filter((id): id is string => typeof id === "string")
      : [];
    return typeof row.id === "string" && typeof row.name === "string"
      ? [{ id: row.id, name: row.name, branchIds, areaIds }]
      : [];
  });
}

export const assignmentService: AssignmentService = {
  async load(page = 1, limit = 100, signal) {
    const identity = await guard(signal);
    return readPage(identity, page, limit, signal);
  },
  async detail(id, signal) {
    const identity = await guard(signal);
    const value = await client.organization(
      `/api/volunteer-assignments/${encodeURIComponent(id)}`,
      "GET",
      undefined,
      signal,
    );
    return mapAssignmentDetail(value, identity);
  },
  async options(signal): Promise<AssignmentOptions> {
    await requireWrite(signal);
    const [projects, branches, volunteers, facilities, supervisors] =
      await Promise.all([
        client.organization(
          "/api/v1/projects?page=1&limit=100",
          "GET",
          undefined,
          signal,
        ),
        client.organizationRaw("/branches", "GET", undefined, signal),
        client.organization(
          "/api/volunteers/profiles?page=1&limit=100",
          "GET",
          undefined,
          signal,
        ),
        client.organization(
          "/api/volunteer-assignments/facilities",
          "GET",
          undefined,
          signal,
        ),
        client.organization(
          "/api/volunteer-assignments/supervisors",
          "GET",
          undefined,
          signal,
        ),
      ]);
    return {
      projects: projectOptions(projects),
      branches: branchOptions(branches),
      volunteers: volunteerOptions(volunteers),
      supervisors: supervisorOptions(supervisors),
      facilities: facilityOptions(facilities),
      facilitiesAvailable: true,
      supervisorsComplete: true,
    };
  },
  async create(input, signal) {
    await requireWrite(signal);
    const next = validateAssignmentCreate(input);
    const value = await client.organization(
      "/api/volunteer-assignments",
      "POST",
      next,
      signal,
    );
    return mapAssignmentDetail(value, await guard(signal)).record;
  },
  async update(input, signal) {
    await requireWrite(signal);
    const next = validateAssignmentUpdate(input);
    const { id, ...body } = next;
    const value = await client.organization(
      `/api/volunteer-assignments/${encodeURIComponent(id)}`,
      "PATCH",
      body,
      signal,
    );
    return mapAssignmentDetail(value, await guard(signal)).record;
  },
  async complete(id, signal) {
    await requireWrite(signal);
    const value = await client.organization(
      `/api/volunteer-assignments/${encodeURIComponent(id)}/complete`,
      "PATCH",
      undefined,
      signal,
    );
    return mapAssignmentDetail(value, await guard(signal)).record;
  },
  async terminate(id, signal) {
    await requireWrite(signal);
    const value = await client.organization(
      `/api/volunteer-assignments/${encodeURIComponent(id)}/terminate`,
      "PATCH",
      {},
      signal,
    );
    return mapAssignmentDetail(value, await guard(signal)).record;
  },
};
