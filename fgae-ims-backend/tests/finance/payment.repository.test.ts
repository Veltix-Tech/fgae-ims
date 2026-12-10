
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockLoadAccessContext } = vi.hoisted(() => ({
  mockPrisma: {
    payment: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      groupBy: vi.fn(),
    },
  },
  mockLoadAccessContext: vi.fn(),
}));

vi.mock("../../src/config/db.js", () => ({
  default: mockPrisma,
}));

vi.mock("../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mockLoadAccessContext,
}));

import {
  getRegistrationPaymentById,
  getRegistrationPaymentDashboard,
  listRegistrationPayments,
} from "../../src/modules/finance/payment.repository.js";

const makeContext = (
  role: string,
  areaIds: string[] = [],
  branchIds: string[] = [],
) => ({
  role,
  areaIds,
  branchIds,
  rolePermissions: [],
});

const query = {
  page: 1,
  limit: 20,
};

describe("Payment repository organizational scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockLoadAccessContext.mockResolvedValue(
      makeContext("SUPER_ADMIN"),
    );

    mockPrisma.payment.findMany.mockResolvedValue([]);
    mockPrisma.payment.count.mockResolvedValue(0);
    mockPrisma.payment.findFirst.mockResolvedValue(null);
    mockPrisma.payment.groupBy.mockResolvedValue([]);
  });

  it("allows Super Admin to query all payments", async () => {
    await listRegistrationPayments("admin-1", query);

    expect(mockPrisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
  });

  it("restricts Area Manager payments to assigned areas", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("AREA_MANAGER", ["area-1"]),
    );

    await listRegistrationPayments("manager-1", query);

    expect(mockPrisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          application: {
            is: {
              preferredBranch: {
                is: {
                  OR: [
                    {
                      areaId: {
                        in: ["area-1"],
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      }),
    );
  });

  it("restricts Branch Manager payments to assigned branches", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("BRANCH_MANAGER", [], ["branch-1"]),
    );

    await listRegistrationPayments("manager-2", query);

    expect(mockPrisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          application: {
            is: {
              preferredBranch: {
                is: {
                  OR: [
                    {
                      id: {
                        in: ["branch-1"],
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      }),
    );
  });

  it("combines assigned area and branch scopes", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("AREA_MANAGER", ["area-1"], ["branch-2"]),
    );

    await listRegistrationPayments("manager-3", query);

    expect(mockPrisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          application: {
            is: {
              preferredBranch: {
                is: {
                  OR: [
                    { areaId: { in: ["area-1"] } },
                    { id: { in: ["branch-2"] } },
                  ],
                },
              },
            },
          },
        },
      }),
    );
  });

  it("rejects users without organizational scope", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("AREA_MANAGER"),
    );

    await expect(
      listRegistrationPayments("manager-4", query),
    ).rejects.toThrow(
      "No organizational area or branch is assigned to this account",
    );

    expect(mockPrisma.payment.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 when a payment cannot be found within the user's scope", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("BRANCH_MANAGER", [], ["branch-1"]),
    );

    await expect(
      getRegistrationPaymentById("manager-5", "payment-outside-scope"),
    ).rejects.toThrow("Registration payment not found");

    expect(mockPrisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { id: "payment-outside-scope" },
            expect.objectContaining({
              application: expect.any(Object),
            }),
          ],
        },
      }),
    );
  });

  it("applies organizational scope to payment dashboard aggregation", async () => {
    mockLoadAccessContext.mockResolvedValue(
      makeContext("AREA_MANAGER", ["area-1"]),
    );

    await getRegistrationPaymentDashboard("manager-6");

    expect(mockPrisma.payment.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          application: {
            is: {
              preferredBranch: {
                is: {
                  OR: [{ areaId: { in: ["area-1"] } }],
                },
              },
            },
          },
        },
      }),
    );
  });
});
