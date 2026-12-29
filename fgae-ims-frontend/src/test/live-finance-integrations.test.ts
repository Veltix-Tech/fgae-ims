import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  restore: vi.fn(),
  organization: vi.fn(),
}));

vi.mock("../services/adapters/live-auth", () => ({
  authService: { restore: mocks.restore },
  client: { organization: mocks.organization },
}));

import { financePaymentService } from "../services/adapters/live-payments";
import { financeDashboardService } from "../services/adapters/live-finance-dashboard";
import type { Identity } from "../services/contracts/auth";

const identity: Identity = {
  id: "finance-1",
  name: "Finance Officer",
  email: "finance@example.test",
  accountState: "ACTIVE",
  mustChangePassword: false,
  grants: [{ role: "FINANCE_OFFICER", scope: { kind: "global", id: "*" } }],
};

describe("live Finance integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.restore.mockResolvedValue(identity);
  });

  it("passes backend from and to filters to the payment list endpoint", async () => {
    mocks.organization.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
    });

    await financePaymentService.list({
      page: 1,
      limit: 100,
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-31T23:59:59.999Z",
    });

    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/finance/payments?page=1&limit=100&from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-31T23%3A59%3A59.999Z",
      "GET",
      undefined,
      undefined,
    );
  });

  it("uses the backend status and does not invent replayed approval data", async () => {
    mocks.organization.mockResolvedValue({
      id: "allowance-1",
      status: "FINANCE_APPROVED",
    });

    const result = await financeDashboardService.approve({
      id: "allowance-1",
      idempotencyKey: "approval-1",
    });

    expect(result).toEqual({
      id: "allowance-1",
      status: "FINANCE_APPROVED",
    });
  });
});
