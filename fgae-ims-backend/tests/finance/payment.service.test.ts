
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listRegistrationPayments: vi.fn(),
  getRegistrationPaymentById: vi.fn(),
  getRegistrationPaymentDashboard: vi.fn(),
}));

vi.mock("../../src/modules/finance/payment.repository.js", () => ({
  listRegistrationPayments: mocks.listRegistrationPayments,
  getRegistrationPaymentById: mocks.getRegistrationPaymentById,
  getRegistrationPaymentDashboard: mocks.getRegistrationPaymentDashboard,
}));

import { createPaymentService } from "../../src/modules/finance/payment.service.js";

describe("Payment service", () => {
  const service = createPaymentService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("delegates payment listing to the repository", async () => {
    const result = {
      items: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      },
    };

    mocks.listRegistrationPayments.mockResolvedValue(result);

    await expect(
      service.listPayments("user-1", {
        page: 1,
        limit: 20,
      }),
    ).resolves.toEqual(result);

    expect(mocks.listRegistrationPayments).toHaveBeenCalledWith(
      "user-1",
      { page: 1, limit: 20 },
    );
  });

  it("delegates payment detail lookup to the repository", async () => {
    const payment = { id: "payment-1" };

    mocks.getRegistrationPaymentById.mockResolvedValue(payment);

    await expect(
      service.getPayment("user-1", "payment-1"),
    ).resolves.toEqual(payment);

    expect(mocks.getRegistrationPaymentById).toHaveBeenCalledWith(
      "user-1",
      "payment-1",
    );
  });

  it("builds dashboard totals by currency and payment status", async () => {
    mocks.getRegistrationPaymentDashboard.mockResolvedValue([
      { status: "PENDING", currency: "ETB", count: 3, amount: 300 },
      { status: "PROCESSING", currency: "ETB", count: 2, amount: 200 },
      { status: "VERIFIED", currency: "ETB", count: 5, amount: 500 },
      { status: "FAILED", currency: "ETB", count: 2, amount: 200 },
      { status: "EXPIRED", currency: "ETB", count: 1, amount: 100 },
      { status: "UNKNOWN", currency: "ETB", count: 1, amount: 100 },
      { status: "VERIFIED", currency: "USD", count: 2, amount: 80 },
    ]);

    const result = await service.getPaymentDashboard("user-1");

    expect(result.totalPayments).toBe(16);

    expect(result.currencies).toEqual([
      {
        currency: "ETB",
        totalPayments: 14,
        verifiedAmount: 500,
        statusCounts: {
          PENDING: 3,
          PROCESSING: 2,
          VERIFIED: 5,
          FAILED: 2,
          EXPIRED: 1,
          UNKNOWN: 1,
        },
      },
      {
        currency: "USD",
        totalPayments: 2,
        verifiedAmount: 80,
        statusCounts: {
          PENDING: 0,
          PROCESSING: 0,
          VERIFIED: 2,
          FAILED: 0,
          EXPIRED: 0,
          UNKNOWN: 0,
        },
      },
    ]);

    expect(mocks.getRegistrationPaymentDashboard).toHaveBeenCalledWith(
      "user-1",
    );
  });

  it("returns an empty dashboard when no payments exist", async () => {
    mocks.getRegistrationPaymentDashboard.mockResolvedValue([]);

    await expect(
      service.getPaymentDashboard("user-1"),
    ).resolves.toEqual({
      totalPayments: 0,
      currencies: [],
    });
  });
});
