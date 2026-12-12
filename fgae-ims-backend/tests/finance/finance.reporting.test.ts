import { describe, expect, it } from "vitest";

import { buildAllowanceDashboard } from "../../src/modules/finance/finance.service.js";
import type { AllowanceRequest } from "../../src/modules/finance/finance.types.js";

const makeRequest = (
  overrides: Partial<AllowanceRequest> = {},
): AllowanceRequest => ({
  id: "allowance-1",
  volunteerId: "volunteer-1",
  amount: 100,
  currency: "ETB",
  reason: "Transport allowance",
  status: "SUBMITTED",
  submittedAt: new Date("2026-12-01T10:00:00Z"),
  reviewedById: null,
  rejectionReason: null,
  ...overrides,
});

describe("Finance allowance reporting", () => {
  it("returns an empty summary when there are no requests", () => {
    expect(buildAllowanceDashboard([])).toEqual({
      totalRequests: 0,
      currencies: [],
    });
  });

  it("groups amounts separately by currency", () => {
    const result = buildAllowanceDashboard([
      makeRequest({ id: "1", amount: 100, currency: "ETB" }),
      makeRequest({ id: "2", amount: 50, currency: "ETB" }),
      makeRequest({ id: "3", amount: 20, currency: "USD" }),
    ]);

    expect(result.totalRequests).toBe(3);
    expect(result.currencies).toHaveLength(2);

    expect(result.currencies).toContainEqual(
      expect.objectContaining({
        currency: "ETB",
        requestCount: 2,
        totalRequestedAmount: 150,
      }),
    );

    expect(result.currencies).toContainEqual(
      expect.objectContaining({
        currency: "USD",
        requestCount: 1,
        totalRequestedAmount: 20,
      }),
    );
  });

  it("counts all allowance statuses and totals only Finance-approved amounts", () => {
    const result = buildAllowanceDashboard([
      makeRequest({ id: "1", amount: 100, status: "FINANCE_APPROVED" }),
      makeRequest({ id: "2", amount: 200, status: "FINANCE_APPROVED" }),
      makeRequest({ id: "3", amount: 300, status: "FORWARDED_TO_FINANCE" }),
      makeRequest({ id: "4", amount: 400, status: "SUPERVISOR_REJECTED" }),
      makeRequest({ id: "5", amount: 500, status: "FINANCE_REJECTED" }),
      makeRequest({ id: "6", amount: 600, status: "SUBMITTED" }),
    ]);

    const etb = result.currencies[0];

    expect(etb).toMatchObject({
      requestCount: 6,
      totalRequestedAmount: 2100,
      approvedAmount: 300,
      statusCounts: {
        SUBMITTED: 1,
        SUPERVISOR_REJECTED: 1,
        FORWARDED_TO_FINANCE: 1,
        FINANCE_APPROVED: 2,
        FINANCE_REJECTED: 1,
      },
    });
  });

  it("normalizes currency codes and sorts currencies", () => {
    const result = buildAllowanceDashboard([
      makeRequest({ id: "1", currency: "usd" }),
      makeRequest({ id: "2", currency: "etb" }),
    ]);

    expect(result.currencies.map((item) => item.currency)).toEqual([
      "ETB",
      "USD",
    ]);
  });
});
