export const ALLOWANCE_STATUSES = {
  SUBMITTED: "SUBMITTED",
  SUPERVISOR_REJECTED: "SUPERVISOR_REJECTED",
  FORWARDED_TO_FINANCE: "FORWARDED_TO_FINANCE",
  FINANCE_APPROVED: "FINANCE_APPROVED",
  FINANCE_REJECTED: "FINANCE_REJECTED",
} as const;

export type AllowanceStatus =
  (typeof ALLOWANCE_STATUSES)[keyof typeof ALLOWANCE_STATUSES];

export interface CreateAllowanceInput {
  amount: number;
  currency: string;
  reason: string;
  volunteerAssignmentId?: string | undefined;
}

export interface AllowanceRepository {
  create(
    input: CreateAllowanceInput & { requestedById: string },
  ): Promise<AllowanceRequest>;

  findById(id: string): Promise<AllowanceRequest | null>;

  /**
   * Must verify the actor's role and organizational scope
   * against trusted database records.
   *
   * Volunteers: own requests only.
   * Field Supervisors: assigned area/branch only.
   * Finance Officers: assigned area/branch only.
   * Super Admin: global access.
   */
  canAccessAllowance(actorId: string, allowanceId: string): Promise<boolean>;

  /**
   * Return only forwarded requests within the Finance Officer's
   * authorized organizational scope.
   */
  listForwardedForFinance(actorId: string): Promise<AllowanceRequest[]>;

  /**
   * Return submitted requests for active volunteer assignments owned by the
   * Field Supervisor, constrained by the supervisor's branch scope.
   */
  listSubmittedForSupervisor(actorId: string): Promise<AllowanceRequest[]>;

  /**
   * Apply organizational scope filtering BEFORE returning records.
   * Dashboard aggregation must never receive out-of-scope records.
   */
  listForDashboard(actorId: string): Promise<AllowanceRequest[]>;

  /**
   * Must perform an atomic conditional status transition.
   * Revalidate actor authorization and organizational scope
   * as part of the operation, not only in a previous access check.
   */
  transitionStatus(input: {
    id: string;
    expectedStatus: AllowanceStatus;
    nextStatus: AllowanceStatus;
    actorId: string;
    rejectionReason?: string;
  }): Promise<AllowanceRequest | null>;
}

export interface AllowanceRequest {
  id: string;
  volunteerId: string;
  volunteerAssignmentId?: string | null;
  amount: number;
  currency: string;
  reason: string;
  status: AllowanceStatus;
  submittedAt: Date;
  reviewedById: string | null;
  rejectionReason: string | null;
}
