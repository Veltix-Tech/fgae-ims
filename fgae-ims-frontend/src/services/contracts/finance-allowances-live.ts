import type { Identity } from "./auth";
import { AreaError } from "./areas";
import { canCreateAllowance } from "./allowances";
import { canReviewFinanceQueue } from "./finance-dashboard";
import { isGlobalAdmin } from "./participant-overview";

export const financeAllowanceStatuses = [
  "SUBMITTED",
  "SUPERVISOR_REJECTED",
  "FORWARDED_TO_FINANCE",
  "FINANCE_APPROVED",
  "FINANCE_REJECTED",
] as const;
export type FinanceAllowanceStatus = (typeof financeAllowanceStatuses)[number];

export interface FinanceAllowanceRequest {
  id: string;
  volunteerId: string;
  volunteerAssignmentId: string | null;
  amount: number;
  currency: string;
  reason: string;
  status: FinanceAllowanceStatus;
  submittedAt: string;
  reviewedById: string | null;
  rejectionReason: string | null;
}

export interface FinanceAllowanceQueue {
  identity: Identity;
  stage: "supervisor" | "finance";
  requests: FinanceAllowanceRequest[];
}

export interface FinanceAllowanceCreateInput {
  amount: number;
  currency: string;
  reason: string;
  volunteerAssignmentId?: string;
}

export interface FinanceAllowanceService {
  queue(signal?: AbortSignal): Promise<FinanceAllowanceQueue>;
  submit(
    input: FinanceAllowanceCreateInput,
    signal?: AbortSignal,
  ): Promise<FinanceAllowanceRequest>;
  forward(id: string, signal?: AbortSignal): Promise<FinanceAllowanceRequest>;
  supervisorReject(
    id: string,
    reason: string,
    signal?: AbortSignal,
  ): Promise<FinanceAllowanceRequest>;
  financeApprove(
    id: string,
    signal?: AbortSignal,
  ): Promise<FinanceAllowanceRequest>;
  financeReject(
    id: string,
    reason: string,
    signal?: AbortSignal,
  ): Promise<FinanceAllowanceRequest>;
}

const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const statuses = new Set<string>(financeAllowanceStatuses);

function fail(): never {
  throw new AreaError("INVALID_RESPONSE");
}

function unwrap(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const object = value as Record<string, unknown>;
  return "data" in object ? object.data : value;
}

export function mapFinanceAllowance(value: unknown): FinanceAllowanceRequest {
  const source = unwrap(value);
  if (!source || typeof source !== "object" || Array.isArray(source))
    return fail();
  const row = source as Record<string, unknown>;
  if (
    !text(row.id) ||
    !text(row.volunteerId) ||
    typeof row.amount !== "number" ||
    !Number.isFinite(row.amount) ||
    row.amount <= 0 ||
    !text(row.currency) ||
    !text(row.reason) ||
    !text(row.status) ||
    !statuses.has(row.status) ||
    !text(row.submittedAt) ||
    Number.isNaN(Date.parse(row.submittedAt)) ||
    (row.volunteerAssignmentId !== null &&
      row.volunteerAssignmentId !== undefined &&
      !text(row.volunteerAssignmentId)) ||
    (row.reviewedById !== null &&
      row.reviewedById !== undefined &&
      !text(row.reviewedById)) ||
    (row.rejectionReason !== null &&
      row.rejectionReason !== undefined &&
      typeof row.rejectionReason !== "string")
  )
    return fail();

  return {
    id: row.id,
    volunteerId: row.volunteerId,
    volunteerAssignmentId:
      typeof row.volunteerAssignmentId === "string"
        ? row.volunteerAssignmentId
        : null,
    amount: row.amount,
    currency: row.currency,
    reason: row.reason,
    status: row.status as FinanceAllowanceStatus,
    submittedAt: row.submittedAt,
    reviewedById:
      typeof row.reviewedById === "string" ? row.reviewedById : null,
    rejectionReason:
      typeof row.rejectionReason === "string" ? row.rejectionReason : null,
  };
}

export function mapFinanceAllowanceQueue(
  value: unknown,
  identity: Identity,
  stage: FinanceAllowanceQueue["stage"],
): FinanceAllowanceQueue {
  const source = unwrap(value);
  if (!Array.isArray(source)) return fail();
  return { identity, stage, requests: source.map(mapFinanceAllowance) };
}

export function validateFinanceAllowanceCreate(
  input: FinanceAllowanceCreateInput,
): FinanceAllowanceCreateInput {
  if (
    !input ||
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    !text(input.currency) ||
    input.currency.trim().length !== 3 ||
    !text(input.reason) ||
    input.reason.trim().length < 5 ||
    input.reason.trim().length > 1000 ||
    (input.volunteerAssignmentId !== undefined &&
      !text(input.volunteerAssignmentId))
  )
    throw new AreaError("VALIDATION");

  return {
    amount: input.amount,
    currency: input.currency.trim().toUpperCase(),
    reason: input.reason.trim(),
    ...(input.volunteerAssignmentId
      ? { volunteerAssignmentId: input.volunteerAssignmentId.trim() }
      : {}),
  };
}

export function canSubmitFinanceAllowance(identity: Identity): boolean {
  return canCreateAllowance(identity);
}

export function canReviewFinanceAllowance(identity: Identity): boolean {
  return canReviewFinanceQueue(identity);
}

export function canReviewSupervisorAllowance(identity: Identity): boolean {
  return (
    identity.accountState === "ACTIVE" &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        (grant) =>
          grant.role === "FIELD_SUPERVISOR" &&
          ["global", "area", "branch", "project", "supervision"].includes(
            grant.scope.kind,
          ),
      ))
  );
}
