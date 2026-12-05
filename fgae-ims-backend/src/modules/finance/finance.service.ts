
import { AppError } from "../../utils/AppError.js";

import {
  ALLOWANCE_STATUSES,
  type AllowanceRepository,
  type AllowanceRequest,
  type CreateAllowanceInput,
  type AllowanceStatus,
} from "./finance.types.js";

import type { AllowanceTransferProvider } from "./finance.provider.js";

export interface CurrencyAllowanceSummary {
  currency: string;
  requestCount: number;
  totalRequestedAmount: number;
  paidAmount: number;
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
        paidAmount: 0,
        statusCounts: {
          SUBMITTED: 0,
          SUPERVISOR_REJECTED: 0,
          FORWARDED_TO_FINANCE: 0,
          FINANCE_REJECTED: 0,
          TRANSFER_PROCESSING: 0,
          PAID: 0,
          TRANSFER_FAILED: 0,
          TRANSFER_UNKNOWN: 0,
        },
      };

      summaries.set(currency, summary);
    }

    summary.requestCount++;
    summary.totalRequestedAmount += request.amount;
    summary.statusCounts[request.status]++;

    if (request.status === "PAID") {
      summary.paidAmount += request.amount;
    }
  }

  return {
    totalRequests: requests.length,
    currencies: [...summaries.values()].sort((a, b) =>
      a.currency.localeCompare(b.currency),
    ),
  };
};

export const createFinanceService = (
  repository: AllowanceRepository,
  transferProvider: AllowanceTransferProvider,
) => {
  const requireAccessibleAllowance = async (
    actorId: string,
    allowanceId: string,
  ): Promise<AllowanceRequest> => {
    const allowed = await repository.canAccessAllowance(
      actorId,
      allowanceId,
    );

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
  volunteerId: string,
  input: CreateAllowanceInput,
): Promise<AllowanceRequest> => {
  if (!volunteerId) {
    throw new AppError("Authenticated volunteer is required", 401);
  }

  return repository.create({
    ...input,
    volunteerId,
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
      throw new AppError(
        "Allowance request has already been processed",
        409,
      );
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
      throw new AppError(
        "Allowance request has already been processed",
        409,
      );
    }

    return updated;
  };

  const getFinanceQueue = async (
    financeOfficerId: string,
  ): Promise<AllowanceRequest[]> => {
    return repository.listForwardedForFinance(financeOfficerId);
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

    if (
      allowance.status !== ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE
    ) {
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
      throw new AppError(
        "Allowance request has already been processed",
        409,
      );
    }

    return updated;
  };

  const initiateAllowanceTransfer = async (
    financeOfficerId: string,
    allowanceId: string,
  ): Promise<AllowanceRequest> => {
    const allowance = await requireAccessibleAllowance(
      financeOfficerId,
      allowanceId,
    );

    if (
      allowance.status !== ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE
    ) {
      throw new AppError(
        "Only forwarded allowance requests can be disbursed",
        409,
      );
    }

    // Claim the request before calling the external provider.
    // The repository must implement this as an atomic status transition.
    const claimed = await repository.transitionStatus({
      id: allowanceId,
      expectedStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
      nextStatus: ALLOWANCE_STATUSES.TRANSFER_PROCESSING,
      actorId: financeOfficerId,
    });

    if (!claimed) {
      throw new AppError(
        "Allowance request has already been processed",
        409,
      );
    }

    let result;

    try {
      result = await transferProvider.transfer({
        allowanceId: allowance.id,
        amount: allowance.amount,
        currency: allowance.currency,
        volunteerId: allowance.volunteerId,
        // Stable across retries for this allowance.
        idempotencyKey: `allowance-${allowance.id}`,
      });
    } catch {
      result = {
        outcome: "UNKNOWN" as const,
        reason: "The transfer provider response could not be confirmed",
      };
    }

    const nextStatus =
      result.outcome === "SUCCESS"
        ? ALLOWANCE_STATUSES.PAID
        : result.outcome === "FAILED"
          ? ALLOWANCE_STATUSES.TRANSFER_FAILED
          : ALLOWANCE_STATUSES.TRANSFER_UNKNOWN;

    
const updated = await repository.transitionStatus({
  id: allowanceId,
  expectedStatus: ALLOWANCE_STATUSES.TRANSFER_PROCESSING,
  nextStatus,
  actorId: financeOfficerId,

  ...(result.outcome === "FAILED" || result.outcome === "UNKNOWN"
    ? { rejectionReason: result.reason }
    : {}),

  ...(result.outcome === "SUCCESS"
    ? { providerReference: result.providerReference }
    : {}),
});


    if (!updated) {
      throw new AppError(
        "Transfer result requires reconciliation",
        409,
      );
    }

    return updated;
  };


const reconcileAllowanceTransfer = async (
  financeOfficerId: string,
  allowanceId: string,
): Promise<AllowanceRequest> => {
  const allowance = await requireAccessibleAllowance(
    financeOfficerId,
    allowanceId,
  );

  if (allowance.status !== ALLOWANCE_STATUSES.TRANSFER_UNKNOWN) {
    throw new AppError(
      "Only transfers with an unknown outcome can be reconciled",
      409,
    );
  }

  // Check the original transfer. Never initiate another transfer here.
  const result = await transferProvider.getTransferStatus({
    allowanceId: allowance.id,
    idempotencyKey: `allowance-${allowance.id}`,
  });

  // The provider still cannot confirm the outcome.
  if (result.outcome === "UNKNOWN") {
    return allowance;
  }

  const updated = await repository.transitionStatus({
    id: allowanceId,
    expectedStatus: ALLOWANCE_STATUSES.TRANSFER_UNKNOWN,
    nextStatus:
      result.outcome === "SUCCESS"
        ? ALLOWANCE_STATUSES.PAID
        : ALLOWANCE_STATUSES.TRANSFER_FAILED,
    actorId: financeOfficerId,
    ...(result.outcome === "SUCCESS"
      ? { providerReference: result.providerReference }
      : { rejectionReason: result.reason }),
  });

  if (!updated) {
    throw new AppError(
      "Transfer reconciliation requires another review",
      409,
    );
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
    rejectByFinance,
    initiateAllowanceTransfer,
    reconcileAllowanceTransfer,
    getAllowanceDashboard,
  };
};
