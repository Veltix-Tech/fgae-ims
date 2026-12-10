import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";

import { createFinanceController } from "../../src/modules/finance/finance.controller.js";

describe("Finance controller", () => {
  it("returns the dashboard for the authenticated actor", async () => {
    const dashboard = {
      totalRequests: 2,
      currencies: [
        {
          currency: "ETB",
          requestCount: 2,
          totalRequestedAmount: 500,
          approvedAmount: 200,
          statusCounts: {
            SUBMITTED: 1,
            SUPERVISOR_REJECTED: 0,
            FORWARDED_TO_FINANCE: 0,
            FINANCE_APPROVED: 1,
            FINANCE_REJECTED: 0,
          },
        },
      ],
    };

    const service = {
      getAllowanceDashboard: vi.fn().mockResolvedValue(dashboard),
    } as unknown as Parameters<typeof createFinanceController>[0];

    const controller = createFinanceController(service);

    const req = {
      auth: { userId: "finance-officer-1" },
    } as never;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;

    const next = vi.fn();

    await controller.getAllowanceDashboard(req, res, next);

    expect(service.getAllowanceDashboard).toHaveBeenCalledWith(
      "finance-officer-1",
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      data: dashboard,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("approves a forwarded allowance request through Finance", async () => {
    const approvedAllowance = {
      id: "allowance-1",
      status: "FINANCE_APPROVED",
    };

    const service = {
      approveByFinance: vi.fn().mockResolvedValue(approvedAllowance),
    } as unknown as Parameters<typeof createFinanceController>[0];

    const controller = createFinanceController(service);

    const req = {
      auth: { userId: "finance-officer-1" },
      params: { id: "allowance-1" },
    } as never;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;

    const next = vi.fn();

    await controller.approveByFinance(req, res, next);

    expect(service.approveByFinance).toHaveBeenCalledWith(
      "finance-officer-1",
      "allowance-1",
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      data: approvedAllowance,
    });

    expect(next).not.toHaveBeenCalled();
  });
});
