
export const ALLOWANCE_STATUSES = {
  SUBMITTED: "SUBMITTED",
  SUPERVISOR_REJECTED: "SUPERVISOR_REJECTED",
  FORWARDED_TO_FINANCE: "FORWARDED_TO_FINANCE",
  FINANCE_REJECTED: "FINANCE_REJECTED",
  TRANSFER_PROCESSING: "TRANSFER_PROCESSING",
  PAID: "PAID",
  TRANSFER_FAILED: "TRANSFER_FAILED",
  TRANSFER_UNKNOWN: "TRANSFER_UNKNOWN",
} as const;

export type AllowanceStatus =
  (typeof ALLOWANCE_STATUSES)[keyof typeof ALLOWANCE_STATUSES];

export interface CreateAllowanceInput {
  amount: number;
  currency: string;
  reason: string;
}


export interface AllowanceRepository {
  create(
    input: CreateAllowanceInput & { volunteerId: string },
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
  canAccessAllowance(
    actorId: string,
    allowanceId: string,
  ): Promise<boolean>;

  /**
   * Return only forwarded requests within the Finance Officer's
   * authorized organizational scope.
   */
  listForwardedForFinance(
    actorId: string,
  ): Promise<AllowanceRequest[]>;

  /**
   * Apply organizational scope filtering BEFORE returning records.
   * Dashboard aggregation must never receive out-of-scope records.
   */
  listForDashboard(
    actorId: string,
  ): Promise<AllowanceRequest[]>;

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
    providerReference?: string;
  }): Promise<AllowanceRequest | null>;
}


export interface AllowanceRequest {
  id: string;
  volunteerId: string;
  amount: number;
  currency: string;
  reason: string;
  status: AllowanceStatus;
  submittedAt: Date;
  reviewedById: string | null;
  rejectionReason: string | null;
  providerReference?: string | null;
}
