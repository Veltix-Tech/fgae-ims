import type { Identity } from "./auth";
import { AreaError } from "./areas";

export const assignmentStates = ["ACTIVE", "COMPLETED", "TERMINATED"] as const;
export type AssignmentState = (typeof assignmentStates)[number];
export const conflictPolicies = ["BLOCK", "WARN_ALLOW"] as const;
export type ConflictPolicy = (typeof conflictPolicies)[number];
export interface AssignmentHistoryEntry {
  id: string;
  action: string;
  actor: string;
  actorId?: string;
  at: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}

export interface AssignmentRecord {
  id: string;
  volunteerId: string;
  volunteerName: string;
  volunteerNumber?: string | null;
  projectId: string | null;
  projectName: string | null;
  projectStatus?: string;
  branchId: string;
  branchCode?: string;
  branchName: string;
  areaId: string;
  healthFacilityId?: string | null;
  healthFacilityName?: string | null;
  supervisorId: string | null;
  supervisorName: string | null;
  startDate: string;
  endDate: string | null;
  state: AssignmentState;
  createdAt: string;
  updatedAt: string;
  version: number;
  history: AssignmentHistoryEntry[];
  facilityId?: string | null;
  facilityName?: string | null;
  verifiedAttendance?: number;
  submittedAttendance?: number;
  needsSupervisor?: boolean;
  historicalSupervisorIds?: string[];
  activityId?: string;
  activityCode?: string;
  activityTitle?: string;
  areaAllocationId?: string;
  areaName?: string;
  branchAllocationId?: string;
  pendingAttendance?: number;
  rejectedAttendance?: number;
  conflictAcknowledged?: boolean;
}

export interface AssignmentBranchOption {
  id: string;
  areaId: string;
  name: string;
  state: "ACTIVE" | "ARCHIVED";
}

export interface AssignmentVolunteerOption {
  id: string;
  name: string;
  branchId: string | null;
  state: "ACTIVE" | "INACTIVE";
}

export interface AssignmentSupervisorOption {
  id: string;
  name: string;
  branchIds: string[];
  areaIds?: string[];
}

export interface AssignmentFacilityOption {
  id: string;
  branchId: string;
  name: string;
  state: "ACTIVE" | "ARCHIVED";
}

export interface AssignmentSnapshot {
  identity: Identity;
  records: AssignmentRecord[];
  pagination: AssignmentPagination;
  branches: AssignmentBranchOption[];
}

export interface AssignmentPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AssignmentOptions {
  projects: AssignmentProjectOption[];
  branches: AssignmentBranchOption[];
  volunteers: AssignmentVolunteerOption[];
  supervisors: AssignmentSupervisorOption[];
  facilities: AssignmentFacilityOption[];
  facilitiesAvailable: boolean;
  supervisorsComplete: boolean;
}

export interface AssignmentProjectOption {
  id: string;
  name: string;
  status: string;
  areaId?: string;
}

export interface AssignmentCreateInput {
  volunteerId: string;
  projectId: string;
  branchId: string;
  healthFacilityId?: string;
  supervisorId: string;
  startDate: string;
  endDate?: string;
}

export interface AssignmentUpdateInput {
  id: string;
  branchId?: string;
  healthFacilityId?: string | null;
  supervisorId?: string | null;
  startDate?: string;
  endDate?: string | null;
  version?: number;
  facilityId?: string | null;
  state?: AssignmentState;
  conflictAcknowledged?: boolean;
  reason?: string;
  idempotencyKey?: string;
}

export interface AssignmentDetail {
  identity: Identity;
  record: AssignmentRecord;
}

export interface AssignmentService {
  load(
    page?: number,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<AssignmentSnapshot>;
  detail(id: string, signal?: AbortSignal): Promise<AssignmentDetail>;
  options(signal?: AbortSignal): Promise<AssignmentOptions>;
  create(
    input: AssignmentCreateInput,
    signal?: AbortSignal,
  ): Promise<AssignmentRecord>;
  update(
    input: AssignmentUpdateInput,
    signal?: AbortSignal,
  ): Promise<AssignmentRecord>;
  complete(id: string, signal?: AbortSignal): Promise<AssignmentRecord>;
  terminate(id: string, signal?: AbortSignal): Promise<AssignmentRecord>;
}

const ready = (identity: Identity) =>
  identity.accountState === "ACTIVE" && !identity.mustChangePassword;
const hasRole = (identity: Identity, role: string) =>
  identity.grants.some((grant) => grant.role === role);
const hasScopedRole = (identity: Identity, role: string) =>
  identity.grants.some((grant) => grant.role === role && !!grant.scope.id);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const date = (value: unknown): value is string =>
  text(value) && Number.isFinite(Date.parse(value));
const fail = (): never => {
  throw new AreaError("INVALID_RESPONSE");
};

export function canReadAssignments(identity: Identity): boolean {
  if (!ready(identity)) return false;
  return (
    hasRole(identity, "SUPER_ADMIN") ||
    hasRole(identity, "HR") ||
    hasScopedRole(identity, "AREA_MANAGER") ||
    hasScopedRole(identity, "BRANCH_MANAGER") ||
    hasScopedRole(identity, "VOLUNTEER_MANAGER") ||
    hasScopedRole(identity, "FIELD_SUPERVISOR")
  );
}

export function canReadAssignmentRecord(
  identity: Identity,
  ..._rest: [unknown?]
): boolean {
  void _rest;
  return canReadAssignments(identity);
}

export function canScheduleAssignments(identity: Identity): boolean {
  if (!ready(identity)) return false;
  return (
    hasRole(identity, "SUPER_ADMIN") ||
    hasScopedRole(identity, "VOLUNTEER_MANAGER") ||
    hasScopedRole(identity, "FIELD_SUPERVISOR")
  );
}

export function canManageAssignment(
  identity: Identity,
  ..._rest: [string?]
): boolean {
  void _rest;
  return canScheduleAssignments(identity);
}

function mapName(value: unknown): string {
  if (typeof value !== "object" || !value) return "";
  const person = value as { firstName?: unknown; lastName?: unknown };
  return [person.firstName, person.lastName].filter(text).join(" ").trim();
}

function mapRecord(value: unknown): AssignmentRecord {
  if (!value || typeof value !== "object") return fail();
  const source = value as Record<string, unknown>;
  const volunteer = source.volunteer as Record<string, unknown> | undefined;
  const project = source.project as Record<string, unknown> | undefined;
  const branch = source.branch as Record<string, unknown> | undefined;
  const facility = source.healthFacility as
    | Record<string, unknown>
    | null
    | undefined;
  const supervisor = source.supervisor as Record<string, unknown> | undefined;
  const record: AssignmentRecord = {
    id: String(source.id ?? ""),
    volunteerId: String(source.volunteerId ?? ""),
    volunteerName: mapName(volunteer?.person),
    volunteerNumber: text(volunteer?.volunteerNumber)
      ? volunteer.volunteerNumber
      : null,
    projectId: String(source.projectId ?? ""),
    projectName: String(project?.name ?? ""),
    projectStatus: String(project?.status ?? ""),
    branchId: String(source.branchId ?? ""),
    branchCode: String(branch?.code ?? ""),
    branchName: String(branch?.name ?? ""),
    areaId: String(branch?.areaId ?? project?.areaId ?? ""),
    healthFacilityId: text(source.healthFacilityId)
      ? source.healthFacilityId
      : null,
    healthFacilityName: text(facility?.name) ? facility.name : null,
    supervisorId: String(source.supervisorId ?? ""),
    supervisorName: mapName(supervisor),
    startDate: String(source.startDate ?? ""),
    endDate: date(source.endDate) ? source.endDate : null,
    state: String(source.status ?? "") as AssignmentState,
    createdAt: String(source.createdAt ?? ""),
    updatedAt: String(source.updatedAt ?? ""),
    version: Number(source.version ?? 1),
    history: Array.isArray(source.history)
      ? (source.history as AssignmentHistoryEntry[])
      : [],
  };
  if (
    !text(record.id) ||
    !text(record.volunteerId) ||
    !text(record.projectId) ||
    !text(record.projectName) ||
    !text(record.branchId) ||
    !text(record.branchName) ||
    !text(record.areaId) ||
    !text(record.supervisorId) ||
    !text(record.supervisorName) ||
    !date(record.startDate) ||
    !assignmentStates.includes(record.state) ||
    !date(record.createdAt) ||
    !date(record.updatedAt)
  )
    return fail();
  return record;
}

export function mapAssignmentList(
  value: unknown,
  identity: Identity,
  metadata?: unknown,
): AssignmentSnapshot {
  if (!canReadAssignments(identity) || !Array.isArray(value)) return fail();
  const records = value.map(mapRecord);
  const raw =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>)
      : {};
  const pagination =
    raw.pagination && typeof raw.pagination === "object"
      ? (raw.pagination as Record<string, unknown>)
      : {};
  const page = Number.isSafeInteger(pagination.page)
    ? Number(pagination.page)
    : 1;
  const limit = Number.isSafeInteger(pagination.limit)
    ? Number(pagination.limit)
    : records.length || 1;
  const total = Number.isSafeInteger(pagination.total)
    ? Number(pagination.total)
    : records.length;
  const totalPages = Number.isSafeInteger(pagination.totalPages)
    ? Number(pagination.totalPages)
    : Math.max(1, Math.ceil(total / Math.max(1, limit)));
  const branches = [
    ...new Map(
      records.map((record) => [
        record.branchId,
        {
          id: record.branchId,
          areaId: record.areaId,
          name: record.branchName,
          state: "ACTIVE" as const,
        },
      ]),
    ).values(),
  ];
  return {
    identity,
    records,
    branches,
    pagination: { page, limit, total, totalPages },
  };
}

export function mapAssignmentDetail(
  value: unknown,
  identity: Identity,
): AssignmentDetail {
  if (!canReadAssignments(identity)) return fail();
  return { identity, record: mapRecord(value) };
}

export function validateAssignmentCreate(
  input: AssignmentCreateInput,
): AssignmentCreateInput {
  if (
    !text(input.volunteerId) ||
    !text(input.projectId) ||
    !text(input.branchId) ||
    !text(input.supervisorId) ||
    !date(input.startDate) ||
    (input.endDate !== undefined && !date(input.endDate)) ||
    (input.endDate !== undefined && input.endDate < input.startDate)
  )
    throw new AreaError("VALIDATION");
  return {
    volunteerId: input.volunteerId.trim(),
    projectId: input.projectId.trim(),
    branchId: input.branchId.trim(),
    ...(input.healthFacilityId?.trim()
      ? { healthFacilityId: input.healthFacilityId.trim() }
      : {}),
    supervisorId: input.supervisorId.trim(),
    startDate: input.startDate,
    ...(input.endDate ? { endDate: input.endDate } : {}),
  };
}

export function validateAssignmentUpdate(
  input: AssignmentUpdateInput,
): AssignmentUpdateInput {
  if (
    !text(input.id) ||
    Object.keys(input).length === 1 ||
    (input.startDate !== undefined && !date(input.startDate)) ||
    (input.endDate !== undefined &&
      input.endDate !== null &&
      !date(input.endDate)) ||
    (input.startDate && input.endDate && input.endDate < input.startDate)
  )
    throw new AreaError("VALIDATION");
  return {
    id: input.id.trim(),
    ...(input.branchId?.trim() ? { branchId: input.branchId.trim() } : {}),
    ...(input.healthFacilityId !== undefined
      ? { healthFacilityId: input.healthFacilityId?.trim() || null }
      : {}),
    ...(input.supervisorId?.trim()
      ? { supervisorId: input.supervisorId.trim() }
      : {}),
    ...(input.startDate ? { startDate: input.startDate } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
  };
}
