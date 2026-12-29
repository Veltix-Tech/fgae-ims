import type { Identity } from "./auth";
import { AreaError } from "./areas";

export const staffRoles = [
  "SUPER_ADMIN",
  "AREA_MANAGER",
  "PROJECT_MANAGER",
  "BRANCH_MANAGER",
  "VOLUNTEER_MANAGER",
  "FIELD_SUPERVISOR",
  "HR",
  "FINANCE_OFFICER",
] as const;
export type StaffRole = (typeof staffRoles)[number];
export type StaffStatus = "ACTIVE" | "PENDING" | "SUSPENDED" | "INACTIVE";

export interface StaffAssignment {
  organizationId: string;
  areaId: string | null;
  areaName: string | null;
  branchId: string | null;
  branchName: string | null;
}

export interface StaffRecord {
  id: string;
  name: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string;
  phone: string | null;
  status: StaffStatus;
  roles: { code: StaffRole | string; name: string }[];
  assignments: StaffAssignment[];
  createdAt: string;
}

export interface StaffSnapshot {
  identity: Identity;
  records: StaffRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface StaffCreateInput {
  email: string;
  phone?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  roleCode: StaffRole;
  organizationId: string;
  areaId?: string;
  branchId?: string;
}

export interface StaffCreateResult {
  identity: Identity;
  staff: StaffRecord;
  role: { code: string; name: string };
  organizationId: string;
  areaId: string | null;
  branchId: string | null;
  initialPassword: string;
}

export type StaffCreateRequest = Omit<StaffCreateInput, "roleCode"> & {
  roleCode: string;
};

export interface StaffService {
  load(
    input?: { page?: number; limit?: number; search?: string },
    signal?: AbortSignal,
  ): Promise<StaffSnapshot>;
  detail(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: StaffRecord }>;
  create(
    input: StaffCreateInput,
    signal?: AbortSignal,
  ): Promise<StaffCreateResult>;
  options(signal?: AbortSignal): Promise<StaffCreateOptions>;
  importPreview(file: File, signal?: AbortSignal): Promise<StaffImportPreview>;
  importConfirm(rows: StaffCreateInput[], signal?: AbortSignal): Promise<StaffImportConfirm>;
  downloadImportTemplate(signal?: AbortSignal): Promise<Blob>;
  exportRecords(ids?: string[], signal?: AbortSignal): Promise<Blob>;
}

export interface StaffCreateOption {
  id: string
  name: string
}
export interface StaffCreateAreaOption extends StaffCreateOption {
  organizationId: string
}
export interface StaffCreateBranchOption extends StaffCreateOption {
  organizationId: string
  areaId: string
}
export interface StaffCreateOptions {
  organizations: StaffCreateOption[]
  areas: StaffCreateAreaOption[]
  branches: StaffCreateBranchOption[]
}
export interface StaffImportPreview {
  totalRows: number
  validCount: number
  invalidCount: number
  validRows: StaffCreateInput[]
  invalidRows: Array<{ row: number; errors: string[] }>
}
export interface StaffImportConfirm {
  created: unknown[]
  failed: Array<{ index: number; message: string }>
}

const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const date = (value: unknown): value is string =>
  text(value) && Number.isFinite(Date.parse(value));
const role = (value: unknown): StaffRole | string =>
  value === "HR_OFFICER" ? "HR" : String(value);

function mapRecord(value: unknown): StaffRecord {
  if (!value || typeof value !== "object")
    throw new AreaError("INVALID_RESPONSE");
  const row = value as Record<string, any>;
  if (
    !text(row.id) ||
    !text(row.firstName) ||
    !text(row.lastName) ||
    !text(row.email) ||
    !["ACTIVE", "PENDING", "SUSPENDED", "INACTIVE"].includes(row.status) ||
    !date(row.createdAt) ||
    !Array.isArray(row.roleAssignments) ||
    !Array.isArray(row.assignments)
  )
    throw new AreaError("INVALID_RESPONSE");
  return {
    id: row.id,
    name: [row.firstName, row.middleName, row.lastName].filter(text).join(" "),
    firstName: row.firstName,
    middleName: row.middleName ?? null,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone ?? null,
    status: row.status,
    roles: row.roleAssignments.map((entry: any) => ({
      code: role(entry?.role?.code),
      name: text(entry?.role?.name) ? entry.role.name : role(entry?.role?.code),
    })),
    assignments: row.assignments.map((entry: any) => ({
      organizationId: String(entry.organizationId),
      areaId: entry.area?.id ?? null,
      areaName: entry.area?.name ?? null,
      branchId: entry.branchId ?? null,
      branchName: entry.branch?.name ?? entry.branchIdRelation?.name ?? null,
    })),
    createdAt: row.createdAt,
  };
}

export function mapStaffSnapshot(
  value: unknown,
  identity: Identity,
): StaffSnapshot {
  if (!value || typeof value !== "object")
    throw new AreaError("INVALID_RESPONSE");
  const data = value as Record<string, any>;
  if (!Array.isArray(data.items) || !data.pagination)
    throw new AreaError("INVALID_RESPONSE");
  const records = data.items.map(mapRecord);
  if (
    !Number.isInteger(data.pagination.page) ||
    !Number.isInteger(data.pagination.limit) ||
    !Number.isInteger(data.pagination.total) ||
    !Number.isInteger(data.pagination.totalPages)
  )
    throw new AreaError("INVALID_RESPONSE");
  return { identity, records, pagination: data.pagination };
}

export function mapStaffDetail(
  value: unknown,
  identity: Identity,
): { identity: Identity; record: StaffRecord } {
  return { identity, record: mapRecord(value) };
}

export function mapStaffCreated(
  value: unknown,
  identity: Identity,
): StaffCreateResult {
  if (!value || typeof value !== "object")
    throw new AreaError("INVALID_RESPONSE");
  const data = value as Record<string, any>;
  if (
    !data.staff ||
    !text(data.initialPassword) ||
    !data.role ||
    !text(data.organizationId) ||
    typeof data.staff !== "object"
  )
    throw new AreaError("INVALID_RESPONSE");
  const staff = data.staff as Record<string, unknown>;
  return {
    identity,
    staff: mapRecord({
      ...staff,
      roleAssignments: [{ role: { code: data.role, name: data.role } }],
      assignments: [
        {
          organizationId: data.organizationId,
          area: data.areaId ? { id: data.areaId } : null,
          branchId: data.branchId ?? null,
        },
      ],
      createdAt: staff.createdAt,
    }),
    role: {
      code: role(data.role),
      name: role(data.role),
    },
    organizationId: data.organizationId,
    areaId: data.areaId ?? null,
    branchId: data.branchId ?? null,
    initialPassword: data.initialPassword,
  };
}

export function normalizeStaffCreate(
  input: StaffCreateInput,
): StaffCreateRequest {
  return {
    ...input,
    roleCode: input.roleCode === "HR" ? "HR_OFFICER" : input.roleCode,
    email: input.email.trim().toLowerCase(),
    firstName: input.firstName.trim(),
    middleName: input.middleName?.trim() || undefined,
    lastName: input.lastName.trim(),
    phone: input.phone?.trim() || undefined,
    organizationId: input.organizationId.trim(),
    areaId: input.areaId?.trim() || undefined,
    branchId: input.branchId?.trim() || undefined,
  };
}
