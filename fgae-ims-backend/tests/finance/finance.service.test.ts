
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFinanceService } from "../../src/modules/finance/finance.service.js";
import {
  ALLOWANCE_STATUSES,
  type AllowanceRepository,
  type AllowanceRequest,
} from "../../src/modules/finance/finance.types.js";
import type { AllowanceTransferProvider } from "../../src/modules/finance/finance.provider.js";

const makeAllowance = (
  overrides: Partial<AllowanceRequest> = {},
): AllowanceRequest => ({
  id: "allowance-1",
  volunteerId: "volunteer-1",
  amount: 1500,
  currency: "ETB",
  reason: "Transport allowance for field activities",
  status: ALLOWANCE_STATUSES.SUBMITTED,
  submittedAt: new Date("2026-12-01T10:00:00Z"),
  reviewedById: null,
  rejectionReason: null,
  ...overrides,
});

describe("Finance allowance service", () => {
  let allowance: AllowanceRequest;
  let repository: AllowanceRepository;
  let service: ReturnType<typeof createFinanceService>;
  let transferProvider: AllowanceTransferProvider;

  beforeEach(() => {
    allowance = makeAllowance();

    transferProvider = {
      transfer: vi.fn(async () => ({
        outcome: "SUCCESS" as const,
        providerReference: "TEST-TRANSFER-001",
      })),
      getTransferStatus: vi.fn(),
    };

    repository = {
      create: vi.fn(async (input) => ({
        ...makeAllowance(),
        volunteerId: input.volunteerId,
        amount: input.amount,
        currency: input.currency,
        reason: input.reason,
      })),

      findById: vi.fn(async () => allowance),

      canAccessAllowance: vi.fn(async () => true),

      listForwardedForFinance: vi.fn(async () => [
        makeAllowance({
          status: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
        }),
      ]),

      listForDashboard: vi.fn(async (_actorId: string) => [
        makeAllowance({
          id: "allowance-1",
          amount: 1500,
          currency: "ETB",
          status: ALLOWANCE_STATUSES.PAID,
        }),
        makeAllowance({
          id: "allowance-2",
          amount: 500,
          currency: "ETB",
          status: ALLOWANCE_STATUSES.SUBMITTED,
        }),
        makeAllowance({
          id: "allowance-3",
          amount: 20,
          currency: "USD",
          status: ALLOWANCE_STATUSES.PAID,
        }),
      ]),

      transitionStatus: vi.fn(async (input) => {
        // Simulate an atomic conditional status transition.
        if (allowance.status !== input.expectedStatus) {
          return null;
        }

        allowance = {
          ...allowance,
          status: input.nextStatus,
          reviewedById: input.actorId,
          rejectionReason: input.rejectionReason ?? null,
          providerReference: input.providerReference ?? null,
        };

        return allowance;
      }),
    };

    service = createFinanceService(repository, transferProvider);
  });

  describe("submitAllowance", () => {
    it("creates a request for the authenticated volunteer", async () => {
      const result = await service.submitAllowance("volunteer-1", {
        amount: 1500,
        currency: "ETB",
        reason: "Transport allowance for field activities",
      });

      expect(repository.create).toHaveBeenCalledWith({
        volunteerId: "volunteer-1",
        amount: 1500,
        currency: "ETB",
        reason: "Transport allowance for field activities",
      });

      expect(result.volunteerId).toBe("volunteer-1");
    });

    it("does not create a request without an authenticated volunteer ID", async () => {
  await expect(
    service.submitAllowance("", {
      amount: 500,
      currency: "ETB",
      reason: "Transportation expenses",
    }),
  ).rejects.toMatchObject({
    statusCode: 401,
  });

  expect(repository.create).not.toHaveBeenCalled();
});
  });

  describe("supervisor review", () => {
    it("forwards a submitted request to Finance", async () => {
      const result = await service.forwardAllowanceToFinance(
        "supervisor-1",
        "allowance-1",
      );

      expect(repository.transitionStatus).toHaveBeenCalledWith({
        id: "allowance-1",
        expectedStatus: ALLOWANCE_STATUSES.SUBMITTED,
        nextStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
        actorId: "supervisor-1",
      });

      expect(result.status).toBe(
        ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
      );
    });

    it("rejects a submitted request with a reason", async () => {
      const result = await service.rejectBySupervisor(
        "supervisor-1",
        "allowance-1",
        "The submitted information is incomplete",
      );

      expect(result.status).toBe(
        ALLOWANCE_STATUSES.SUPERVISOR_REJECTED,
      );

      expect(result.rejectionReason).toBe(
        "The submitted information is incomplete",
      );
    });

    it("does not allow a supervisor to process an already forwarded request", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      await expect(
        service.forwardAllowanceToFinance(
          "supervisor-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Only submitted allowance requests can be forwarded",
      );

      expect(repository.transitionStatus).not.toHaveBeenCalled();
    });
  });

  describe("Finance review", () => {
    it("rejects a forwarded request with a reason", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      const result = await service.rejectByFinance(
        "finance-1",
        "allowance-1",
        "The request does not meet the allowance requirements",
      );

      expect(result.status).toBe(
        ALLOWANCE_STATUSES.FINANCE_REJECTED,
      );

      expect(result.rejectionReason).toBe(
        "The request does not meet the allowance requirements",
      );
    });

    it("does not allow Finance to reject a request that was not forwarded", async () => {
      await expect(
        service.rejectByFinance(
          "finance-1",
          "allowance-1",
          "Invalid request",
        ),
      ).rejects.toThrow(
        "Only forwarded allowance requests can be rejected by Finance",
      );

      expect(repository.transitionStatus).not.toHaveBeenCalled();
    });
  });

  describe("access and concurrent processing", () => {
    it("does not expose requests outside the actor's scope", async () => {
      vi.mocked(repository.canAccessAllowance).mockResolvedValue(false);

      await expect(
        service.forwardAllowanceToFinance(
          "supervisor-1",
          "allowance-1",
        ),
      ).rejects.toThrow("Allowance request not found");

      expect(repository.findById).not.toHaveBeenCalled();
    });

    it("rejects a concurrent status change", async () => {
      vi.mocked(repository.transitionStatus).mockResolvedValue(null);

      await expect(
        service.forwardAllowanceToFinance(
          "supervisor-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Allowance request has already been processed",
      );
    });

    it("does not fetch or process an allowance outside the actor's scope", async () => {
  repository.canAccessAllowance.mockResolvedValue(false);

  await expect(
    service.forwardAllowanceToFinance(
      "unauthorized-supervisor",
      "allowance-1",
    ),
  ).rejects.toMatchObject({
    statusCode: 404,
  });

  expect(repository.findById).not.toHaveBeenCalled();
  expect(repository.transitionStatus).not.toHaveBeenCalled();
});
  });

  describe("Finance queue and allowance transfers", () => {
    it("returns the Finance Officer's forwarded allowance queue", async () => {
      const result = await service.getFinanceQueue("finance-1");

      expect(repository.listForwardedForFinance).toHaveBeenCalledWith(
        "finance-1",
      );

      expect(result).toHaveLength(1);
    });

    it("marks an allowance as PAID after confirmed provider success", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      const result = await service.initiateAllowanceTransfer(
        "finance-1",
        "allowance-1",
      );

      expect(transferProvider.transfer).toHaveBeenCalledWith({
        allowanceId: "allowance-1",
        amount: 1500,
        currency: "ETB",
        volunteerId: "volunteer-1",
        idempotencyKey: "allowance-allowance-1",
      });

      expect(result.status).toBe(ALLOWANCE_STATUSES.PAID);
      expect(result.providerReference).toBe("TEST-TRANSFER-001");
    });

    it("marks a failed transfer as TRANSFER_FAILED", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      vi.mocked(transferProvider.transfer).mockResolvedValue({
        outcome: "FAILED",
        reason: "Provider declined the transfer",
      });

      const result = await service.initiateAllowanceTransfer(
        "finance-1",
        "allowance-1",
      );

      expect(result.status).toBe(
        ALLOWANCE_STATUSES.TRANSFER_FAILED,
      );

      expect(result.rejectionReason).toBe(
        "Provider declined the transfer",
      );
    });

    it("does not mark an uncertain transfer as PAID or FAILED", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      vi.mocked(transferProvider.transfer).mockRejectedValue(
        new Error("Network timeout"),
      );

      const result = await service.initiateAllowanceTransfer(
        "finance-1",
        "allowance-1",
      );

      expect(result.status).toBe(
        ALLOWANCE_STATUSES.TRANSFER_UNKNOWN,
      );
    });

    it("does not initiate a second transfer for an already processed request", async () => {
      allowance.status = ALLOWANCE_STATUSES.PAID;

      await expect(
        service.initiateAllowanceTransfer(
          "finance-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Only forwarded allowance requests can be disbursed",
      );

      expect(transferProvider.transfer).not.toHaveBeenCalled();
    });

    it("does not call the provider when another request already claimed the allowance", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      vi.mocked(repository.transitionStatus).mockResolvedValueOnce(null);

      await expect(
        service.initiateAllowanceTransfer(
          "finance-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Allowance request has already been processed",
      );

      expect(transferProvider.transfer).not.toHaveBeenCalled();
    });

    it("does not retry a transfer with an unknown outcome", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      vi.mocked(transferProvider.transfer).mockRejectedValue(
        new Error("Network timeout"),
      );

      const firstResult = await service.initiateAllowanceTransfer(
        "finance-1",
        "allowance-1",
      );

      expect(firstResult.status).toBe(
        ALLOWANCE_STATUSES.TRANSFER_UNKNOWN,
      );

      await expect(
        service.initiateAllowanceTransfer(
          "finance-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Only forwarded allowance requests can be disbursed",
      );

      expect(transferProvider.transfer).toHaveBeenCalledTimes(1);
    });

    it("requires reconciliation when the provider succeeds but the final status update fails", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      // First call successfully claims the allowance.
      // Second call simulates failure to save the provider result.
      vi.mocked(repository.transitionStatus)
        .mockImplementationOnce(async (input) => {
          allowance = {
            ...allowance,
            status: input.nextStatus,
            reviewedById: input.actorId,
          };

          return allowance;
        })
        .mockResolvedValueOnce(null);

      await expect(
        service.initiateAllowanceTransfer(
          "finance-1",
          "allowance-1",
        ),
      ).rejects.toThrow(
        "Transfer result requires reconciliation",
      );

      expect(transferProvider.transfer).toHaveBeenCalledTimes(1);
      expect(allowance.status).toBe(
        ALLOWANCE_STATUSES.TRANSFER_PROCESSING,
      );
    });

    it("marks an unknown transfer as PAID after provider confirmation", async () => {
  allowance = {
    ...allowance,
    status: ALLOWANCE_STATUSES.TRANSFER_UNKNOWN,
  };

  transferProvider.getTransferStatus.mockResolvedValue({
    outcome: "SUCCESS",
    providerReference: "provider-ref-123",
  });

  const result = await service.reconcileAllowanceTransfer(
    "finance-officer-1",
    allowance.id,
  );

  expect(result.status).toBe("PAID");
  expect(transferProvider.transfer).not.toHaveBeenCalled();
});

it("keeps the transfer unknown when the provider cannot confirm it", async () => {
  allowance = {
    ...allowance,
    status: ALLOWANCE_STATUSES.TRANSFER_UNKNOWN,
  };

  transferProvider.getTransferStatus.mockResolvedValue({
    outcome: "UNKNOWN",
    reason: "Still processing",
  });

  const result = await service.reconcileAllowanceTransfer(
    "finance-officer-1",
    allowance.id,
  );

  expect(result.status).toBe("TRANSFER_UNKNOWN");
  expect(transferProvider.transfer).not.toHaveBeenCalled();
});

it("does not reconcile a transfer that is not unknown", async () => {
  await expect(
    service.reconcileAllowanceTransfer(
      "finance-officer-1",
      allowance.id,
    ),
  ).rejects.toMatchObject({
    statusCode: 409,
  });

  expect(transferProvider.getTransferStatus).not.toHaveBeenCalled();
});
  });

  describe("Allowance dashboard", () => {
    it("returns currency-separated totals and confirmed paid amounts", async () => {
      const result = await service.getAllowanceDashboard("finance-1");

      expect(repository.listForDashboard).toHaveBeenCalledWith(
        "finance-1",
      );

      expect(result.totalRequests).toBe(3);

      expect(result.currencies).toContainEqual(
        expect.objectContaining({
          currency: "ETB",
          requestCount: 2,
          totalRequestedAmount: 2000,
          paidAmount: 1500,
        }),
      );

      expect(result.currencies).toContainEqual(
        expect.objectContaining({
          currency: "USD",
          requestCount: 1,
          totalRequestedAmount: 20,
          paidAmount: 20,
        }),
      );
    });
  });
});
