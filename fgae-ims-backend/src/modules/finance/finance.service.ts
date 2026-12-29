import { AppError } from "../../utils/AppError.js";

import {
  ALLOWANCE_STATUSES,
  type AllowanceRepository,
  type AllowanceRequest,
  type CreateAllowanceInput,
  type AllowanceStatus,
} from "./finance.types.js";

export interface CurrencyAllowanceSummary {
  currency: string;
  requestCount: number;
  totalRequestedAmount: number;
  approvedAmount: number;
  statusCounts: Record<AllowanceStatus, number>;
}

export interface AllowanceDashboardSummary {
  totalRequests: number;
  currencies: CurrencyAllowanceSummary[];
}

export const buildAllowanceDashboard = (
  requests: readonly AllowanceRequest[],
): AllowanceDashboardSummary => {
  const summaries = new Map<string, CurrencyAllowanceSummary>();

  for (const request of requests) {
    const currency = request.currency.toUpperCase();

    let summary = summaries.get(currency);

    if (!summary) {
      summary = {
        currency,
        requestCount: 0,
        totalRequestedAmount: 0,
        approvedAmount: 0,
        statusCounts: {
          SUBMITTED: 0,
          SUPERVISOR_REJECTED: 0,
          FORWARDED_TO_FINANCE: 0,
          FINANCE_APPROVED: 0,
          FINANCE_REJECTED: 0,
        },
      };

      summaries.set(currency, summary);
    }

    summary.requestCount++;
    summary.totalRequestedAmount += request.amount;
    summary.statusCounts[request.status]++;

    if (request.status === ALLOWANCE_STATUSES.FINANCE_APPROVED) {
      summary.approvedAmount += request.amount;
    }
  }

  return {
    totalRequests: requests.length,
    currencies: [...summaries.values()].sort((a, b) =>
      a.currency.localeCompare(b.currency),
    ),
  };
};

export const createFinanceService = (repository: AllowanceRepository) => {
  const requireAccessibleAllowance = async (
    actorId: string,
    allowanceId: string,
  ): Promise<AllowanceRequest> => {
    const allowed = await repository.canAccessAllowance(actorId, allowanceId);

    if (!allowed) {
      throw new AppError("Allowance request not found", 404);
    }

    const allowance = await repository.findById(allowanceId);

    if (!allowance) {
      throw new AppError("Allowance request not found", 404);
    }

    return allowance;
  };

  const submitAllowance = async (
    requesterUserId: string,
    input: CreateAllowanceInput,
  ): Promise<AllowanceRequest> => {
    if (!requesterUserId) {
      throw new AppError("Authenticated volunteer is required", 401);
    }

    return repository.create({
      ...input,
      requestedById: requesterUserId,
    });
  };

  const forwardAllowanceToFinance = async (
    supervisorId: string,
    allowanceId: string,
  ): Promise<AllowanceRequest> => {
    const allowance = await requireAccessibleAllowance(
      supervisorId,
      allowanceId,
    );

    if (allowance.status !== ALLOWANCE_STATUSES.SUBMITTED) {
      throw new AppError(
        "Only submitted allowance requests can be forwarded",
        409,
      );
    }

    const updated = await repository.transitionStatus({
      id: allowanceId,
      expectedStatus: ALLOWANCE_STATUSES.SUBMITTED,
      nextStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
      actorId: supervisorId,
    });

    if (!updated) {
      throw new AppError("Allowance request has already been processed", 409);
    }

    return updated;
  };

  const rejectBySupervisor = async (
    supervisorId: string,
    allowanceId: string,
    reason: string,
  ): Promise<AllowanceRequest> => {
    const allowance = await requireAccessibleAllowance(
      supervisorId,
      allowanceId,
    );

    if (allowance.status !== ALLOWANCE_STATUSES.SUBMITTED) {
      throw new AppError(
        "Only submitted allowance requests can be rejected by a supervisor",
        409,
      );
    }

    const updated = await repository.transitionStatus({
      id: allowanceId,
      expectedStatus: ALLOWANCE_STATUSES.SUBMITTED,
      nextStatus: ALLOWANCE_STATUSES.SUPERVISOR_REJECTED,
      actorId: supervisorId,
      rejectionReason: reason,
    });

    if (!updated) {
      throw new AppError("Allowance request has already been processed", 409);
    }

    return updated;
  };

  const getFinanceQueue = async (
    financeOfficerId: string,
  ): Promise<AllowanceRequest[]> => {
    return repository.listForwardedForFinance(financeOfficerId);
  };

  const getSupervisorQueue = async (
    supervisorId: string,
  ): Promise<AllowanceRequest[]> => {
    return repository.listSubmittedForSupervisor(supervisorId);
  };

  const approveByFinance = async (
    financeOfficerId: string,
    allowanceId: string,
  ): Promise<AllowanceRequest> => {
    const allowance = await requireAccessibleAllowance(
      financeOfficerId,
      allowanceId,
    );

    if (allowance.status !== ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE) {
      throw new AppError(
        "Only forwarded allowance requests can be approved by Finance",
        409,
      );
    }

    const updated = await repository.transitionStatus({
      id: allowanceId,
      expectedStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
      nextStatus: ALLOWANCE_STATUSES.FINANCE_APPROVED,
      actorId: financeOfficerId,
    });

    if (!updated) {
      throw new AppError("Allowance request has already been processed", 409);
    }

    return updated;
  };

  const rejectByFinance = async (
    financeOfficerId: string,
    allowanceId: string,
    reason: string,
  ): Promise<AllowanceRequest> => {
    const allowance = await requireAccessibleAllowance(
      financeOfficerId,
      allowanceId,
    );

    if (allowance.status !== ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE) {
      throw new AppError(
        "Only forwarded allowance requests can be rejected by Finance",
        409,
      );
    }

    const updated = await repository.transitionStatus({
      id: allowanceId,
      expectedStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
      nextStatus: ALLOWANCE_STATUSES.FINANCE_REJECTED,
      actorId: financeOfficerId,
      rejectionReason: reason,
    });

    if (!updated) {
      throw new AppError("Allowance request has already been processed", 409);
    }

    return updated;
  };

  const getAllowanceDashboard = async (actorId: string) => {
    const requests = await repository.listForDashboard(actorId);

    return buildAllowanceDashboard(requests);
  };

  return {
    submitAllowance,
    forwardAllowanceToFinance,
    rejectBySupervisor,
    getFinanceQueue,
    getSupervisorQueue,
    approveByFinance,
    rejectByFinance,
    getAllowanceDashboard,
  };
};
