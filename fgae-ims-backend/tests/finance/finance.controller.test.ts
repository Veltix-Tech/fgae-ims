
import { describe, expect, it, vi } from "vitest";

import { createFinanceController } from "../../src/modules/finance/finance.controller.js";
import type { Response } from "express";

describe("Finance controller", () => {
  it("returns the dashboard for the authenticated actor", async () => {
    const dashboard = {
      totalRequests: 2,
      currencies: [
        {
          currency: "ETB",
          requestCount: 2,
          totalRequestedAmount: 500,
          paidAmount: 200,
          statusCounts: {
            SUBMITTED: 1,
            SUPERVISOR_REJECTED: 0,
            FORWARDED_TO_FINANCE: 0,
            FINANCE_REJECTED: 0,
            TRANSFER_PROCESSING: 0,
            PAID: 1,
            TRANSFER_FAILED: 0,
            TRANSFER_UNKNOWN: 0,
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
    } as never;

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
});
