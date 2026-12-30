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
  const row = value as Record<string, unknown>;
  if (
    !text(row.id) ||
    !text(row.firstName) ||
    !text(row.lastName) ||
    !text(row.email) ||
    !["ACTIVE", "PENDING", "SUSPENDED", "INACTIVE"].includes(String(row.status)) ||
    !date(row.createdAt) ||
    !Array.isArray(row.roleAssignments) ||
    !Array.isArray(row.assignments)
  )
    throw new AreaError("INVALID_RESPONSE");
  return {
    id: row.id,
    name: [row.firstName, row.middleName, row.lastName].filter(text).join(" "),
    firstName: row.firstName,
    middleName: typeof row.middleName === "string" ? row.middleName : null,
    lastName: row.lastName,
    email: row.email,
    phone: typeof row.phone === "string" ? row.phone : null,
    status: row.status as StaffStatus,
    roles: row.roleAssignments.map((raw) => {
      const entry = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const roleObj = (entry.role && typeof entry.role === "object" ? entry.role : {}) as Record<string, unknown>;
      const code = role(roleObj.code);
      return {
        code,
        name: text(roleObj.name) ? roleObj.name : code,
      };
    }),
    assignments: row.assignments.map((raw) => {
      const entry = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const areaObj = (entry.area && typeof entry.area === "object" ? entry.area : null) as Record<string, unknown> | null;
      const branchObj = (entry.branch && typeof entry.branch === "object" ? entry.branch : null) as Record<string, unknown> | null;
      const branchRelObj = (entry.branchIdRelation && typeof entry.branchIdRelation === "object" ? entry.branchIdRelation : null) as Record<string, unknown> | null;
      return {
        organizationId: String(entry.organizationId),
        areaId: typeof areaObj?.id === "string" ? areaObj.id : null,
        areaName: typeof areaObj?.name === "string" ? areaObj.name : null,
        branchId: typeof entry.branchId === "string" ? entry.branchId : null,
        branchName:
          typeof branchObj?.name === "string"
            ? branchObj.name
            : typeof branchRelObj?.name === "string"
              ? branchRelObj.name
              : null,
      };
    }),
    createdAt: row.createdAt,
  };
}

export function mapStaffSnapshot(
  value: unknown,
  identity: Identity,
): StaffSnapshot {
  if (!value || typeof value !== "object")
    throw new AreaError("INVALID_RESPONSE");
  const data = value as Record<string, unknown>;
  const pagination = (data.pagination && typeof data.pagination === "object"
    ? data.pagination
    : null) as Record<string, unknown> | null;
  if (!Array.isArray(data.items) || !pagination)
    throw new AreaError("INVALID_RESPONSE");
  const records = data.items.map(mapRecord);
  if (
    !Number.isInteger(pagination.page) ||
    !Number.isInteger(pagination.limit) ||
    !Number.isInteger(pagination.total) ||
    !Number.isInteger(pagination.totalPages)
  )
    throw new AreaError("INVALID_RESPONSE");
  return {
    identity,
    records,
    pagination: pagination as StaffSnapshot["pagination"],
  };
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
  const data = value as Record<string, unknown>;
  if (
    !data.staff ||
    !text(data.initialPassword) ||
    !data.role ||
    !text(data.organizationId) ||
    typeof data.staff !== "object"
  )
    throw new AreaError("INVALID_RESPONSE");
  const staff = data.staff as Record<string, unknown>;
  const roleCode = role(data.role);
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
      code: roleCode,
      name: roleCode,
    },
    organizationId: data.organizationId,
    areaId: typeof data.areaId === "string" ? data.areaId : null,
    branchId: typeof data.branchId === "string" ? data.branchId : null,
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
