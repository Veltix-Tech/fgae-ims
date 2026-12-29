import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/config/db.js", () => ({
  default: {
    branch: { findMany: vi.fn() },
    allowanceRequest: {
      groupBy: vi.fn(),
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
  branch: {
    findMany: ReturnType<typeof vi.fn>;
  };
  allowanceRequest: {
    groupBy: ReturnType<typeof vi.fn>;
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
  areaIds: [],
  branchIds: ["branch-1"],
};

describe("HR financial overview and audit logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.mockResolvedValue(hrContext);
    db.branch.findMany.mockResolvedValue([{ id: "branch-1" }]);

    db.allowanceRequest.groupBy.mockResolvedValue([] as never);

    db.auditLog.count.mockResolvedValue(0);
    db.auditLog.findMany.mockResolvedValue([] as never);
  });

  it("returns grouped allowance request information", async () => {
    const result = await getHrFinanceOverview("user-1");

    expect(result).toEqual({
      allowanceRequests: [],
    });

    expect(db.allowanceRequest.groupBy).toHaveBeenCalled();
  });

  it("returns paginated audit logs", async () => {
    db.auditLog.count.mockResolvedValue(25);

    const result = await getHrAuditLogs("user-1", 2, 10, undefined);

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

    await expect(getHrFinanceOverview("user-1")).rejects.toMatchObject({
      statusCode: 403,
    });

    await expect(getHrAuditLogs("user-1")).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects users without an assigned branch", async () => {
    access.mockResolvedValue({
      ...hrContext,
      branchIds: [],
    });
    db.branch.findMany.mockReset();
    db.branch.findMany.mockResolvedValue([]);

    await expect(getHrFinanceOverview("user-1")).rejects.toMatchObject({
      statusCode: 403,
    });

    await expect(getHrAuditLogs("user-1")).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects invalid audit pagination", async () => {
    await expect(getHrAuditLogs("user-1", 1, 101)).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
