import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFinanceService } from "../../src/modules/finance/finance.service.js";
import {
  ALLOWANCE_STATUSES,
  type AllowanceRepository,
  type AllowanceRequest,
} from "../../src/modules/finance/finance.types.js";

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

  beforeEach(() => {
    allowance = makeAllowance();

    repository = {
      create: vi.fn(async (input) => ({
        ...makeAllowance(),
        volunteerId: "volunteer-1",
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

      listSubmittedForSupervisor: vi.fn(async () => [
        makeAllowance({ status: ALLOWANCE_STATUSES.SUBMITTED }),
      ]),

      listForDashboard: vi.fn(async (_actorId: string) => [
        makeAllowance({
          id: "allowance-1",
          amount: 1500,
          currency: "ETB",
          status: ALLOWANCE_STATUSES.FINANCE_APPROVED,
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
          status: ALLOWANCE_STATUSES.FINANCE_APPROVED,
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
        };

        return allowance;
      }),
    };

    service = createFinanceService(repository);
  });

  describe("submitAllowance", () => {
    it("creates a request for the authenticated volunteer", async () => {
      const result = await service.submitAllowance("volunteer-1", {
        amount: 1500,
        currency: "ETB",
        reason: "Transport allowance for field activities",
      });

      expect(repository.create).toHaveBeenCalledWith({
        requestedById: "volunteer-1",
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
    it("returns the repository's scoped submitted queue", async () => {
      const result = await service.getSupervisorQueue("supervisor-1");

      expect(repository.listSubmittedForSupervisor).toHaveBeenCalledWith(
        "supervisor-1",
      );
      expect(result).toHaveLength(1);
      expect(result[0]?.status).toBe(ALLOWANCE_STATUSES.SUBMITTED);
    });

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

      expect(result.status).toBe(ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE);
    });

    it("rejects a submitted request with a reason", async () => {
      const result = await service.rejectBySupervisor(
        "supervisor-1",
        "allowance-1",
        "The submitted information is incomplete",
      );

      expect(result.status).toBe(ALLOWANCE_STATUSES.SUPERVISOR_REJECTED);

      expect(result.rejectionReason).toBe(
        "The submitted information is incomplete",
      );
    });

    it("does not allow a supervisor to process an already forwarded request", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      await expect(
        service.forwardAllowanceToFinance("supervisor-1", "allowance-1"),
      ).rejects.toThrow("Only submitted allowance requests can be forwarded");

      expect(repository.transitionStatus).not.toHaveBeenCalled();
    });
  });

  describe("Finance review", () => {
    it("approves a forwarded request and ends the workflow", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      const result = await service.approveByFinance("finance-1", "allowance-1");

      expect(repository.transitionStatus).toHaveBeenCalledWith({
        id: "allowance-1",
        expectedStatus: ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE,
        nextStatus: ALLOWANCE_STATUSES.FINANCE_APPROVED,
        actorId: "finance-1",
      });

      expect(result.status).toBe(ALLOWANCE_STATUSES.FINANCE_APPROVED);

      expect(result.reviewedById).toBe("finance-1");
    });

    it("rejects a forwarded request with a reason", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      const result = await service.rejectByFinance(
        "finance-1",
        "allowance-1",
        "The request does not meet the allowance requirements",
      );

      expect(result.status).toBe(ALLOWANCE_STATUSES.FINANCE_REJECTED);

      expect(result.rejectionReason).toBe(
        "The request does not meet the allowance requirements",
      );
    });

    it("does not allow Finance to approve a request that was not forwarded", async () => {
      await expect(
        service.approveByFinance("finance-1", "allowance-1"),
      ).rejects.toThrow(
        "Only forwarded allowance requests can be approved by Finance",
      );

      expect(repository.transitionStatus).not.toHaveBeenCalled();
    });

    it("does not allow Finance to reject a request that was not forwarded", async () => {
      await expect(
        service.rejectByFinance("finance-1", "allowance-1", "Invalid request"),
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
        service.forwardAllowanceToFinance("supervisor-1", "allowance-1"),
      ).rejects.toThrow("Allowance request not found");

      expect(repository.findById).not.toHaveBeenCalled();
    });

    it("rejects a concurrent status change", async () => {
      vi.mocked(repository.transitionStatus).mockResolvedValue(null);

      await expect(
        service.forwardAllowanceToFinance("supervisor-1", "allowance-1"),
      ).rejects.toThrow("Allowance request has already been processed");
    });

    it("does not fetch or process an allowance outside the actor's scope", async () => {
      vi.mocked(repository.canAccessAllowance).mockResolvedValue(false);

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

    it("rejects concurrent Finance approval", async () => {
      allowance.status = ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE;

      vi.mocked(repository.transitionStatus).mockResolvedValue(null);

      await expect(
        service.approveByFinance("finance-1", "allowance-1"),
      ).rejects.toThrow("Allowance request has already been processed");
    });
  });

  describe("Finance queue", () => {
    it("returns the Finance Officer's forwarded allowance queue", async () => {
      const result = await service.getFinanceQueue("finance-1");

      expect(repository.listForwardedForFinance).toHaveBeenCalledWith(
        "finance-1",
      );

      expect(result).toHaveLength(1);
      expect(result[0]?.status).toBe(ALLOWANCE_STATUSES.FORWARDED_TO_FINANCE);
    });
  });

  describe("Allowance dashboard", () => {
    it("returns currency-separated totals and approved amounts", async () => {
      const result = await service.getAllowanceDashboard("finance-1");

      expect(repository.listForDashboard).toHaveBeenCalledWith("finance-1");

      expect(result.totalRequests).toBe(3);

      expect(result.currencies).toContainEqual(
        expect.objectContaining({
          currency: "ETB",
          requestCount: 2,
          totalRequestedAmount: 2000,
          approvedAmount: 1500,
        }),
      );

      expect(result.currencies).toContainEqual(
        expect.objectContaining({
          currency: "USD",
          requestCount: 1,
          totalRequestedAmount: 20,
          approvedAmount: 20,
        }),
      );
    });
  });
});
