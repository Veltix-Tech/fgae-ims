
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/config/db.js", () => ({
  default: {
    projectBudgetAllocation: {
      groupBy: vi.fn(),
    },
    allowanceRequest: {
      groupBy: vi.fn(),
    },
    allowanceDisbursement: {
  groupBy: vi.fn(),
  findMany: vi.fn(),
},
    auditLog: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: vi.fn(),
}));

import prisma from "../../src/config/db.js";
import { loadAccessContext } from "../../src/modules/auth/accessService.js";
import {
  getHrFinanceOverview,
  getHrAuditLogs,
} from "../../src/modules/hr/hr.service.js";

const db = prisma as unknown as {
  projectBudgetAllocation: {
    groupBy: ReturnType<typeof vi.fn>;
  };
  allowanceRequest: {
    groupBy: ReturnType<typeof vi.fn>;
  };
  allowanceDisbursement: {
    groupBy: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  auditLog: {
    count: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
};

const access = vi.mocked(loadAccessContext);

const hrContext = {
  role: "HR_OFFICER",
  rolePermissions: ["HR_READ"] as never[],
  areaIds: ["area-1"],
  branchIds: [],
};

describe("HR financial overview and audit logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.mockResolvedValue(hrContext);

    db.projectBudgetAllocation.groupBy.mockResolvedValue([] as never);
    db.allowanceRequest.groupBy.mockResolvedValue([] as never);
    db.allowanceDisbursement.groupBy.mockResolvedValue([] as never);

    db.auditLog.count.mockResolvedValue(0);
    db.auditLog.findMany.mockResolvedValue([] as never);
    db.allowanceDisbursement.findMany.mockResolvedValue([] as never);
  });

  it("returns grouped financial information", async () => {
    const result = await getHrFinanceOverview("user-1");

    expect(result).toEqual({
      budgets: [],
      allowanceRequests: [],
      disbursements: [],
    });

    expect(db.projectBudgetAllocation.groupBy).toHaveBeenCalled();
    expect(db.allowanceRequest.groupBy).toHaveBeenCalled();
    expect(db.allowanceDisbursement.findMany).toHaveBeenCalled();
  });

  it("returns paginated audit logs", async () => {
    db.auditLog.count.mockResolvedValue(25);

    const result = await getHrAuditLogs(
      "user-1",
      2,
      10,
      undefined,
    );

    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });

    expect(db.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("rejects users without access context", async () => {
    access.mockResolvedValue(null);

    await expect(
      getHrFinanceOverview("user-1"),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      getHrAuditLogs("user-1"),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects users without an assigned area", async () => {
    access.mockResolvedValue({
      ...hrContext,
      areaIds: [],
    });

    await expect(
      getHrFinanceOverview("user-1"),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      getHrAuditLogs("user-1"),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects invalid audit pagination", async () => {
    await expect(
      getHrAuditLogs("user-1", 1, 101),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
