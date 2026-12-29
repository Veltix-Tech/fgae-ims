import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/config/db.js", () => ({
  default: {
    branch: { findMany: vi.fn() },
    user: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    volunteer: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    volunteerApplication: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    project: {
      count: vi.fn(),
      findMany: vi.fn(),
    },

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
  getHrStaff,
  getHrVolunteers,
  getHrApplications,
  getHrProjects,
  getHrFinanceOverview,
  getHrAuditLogs,
} from "../../src/modules/hr/hr.service.js";

const db = prisma as unknown as {
  user: {
    count: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  branch: {
    findMany: ReturnType<typeof vi.fn>;
  };
  volunteer: {
    count: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  volunteerApplication: {
    count: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  project: {
    count: ReturnType<typeof vi.fn>;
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

const branchId = "branch-1";

const hrContext = {
  role: "HR_OFFICER",
  rolePermissions: ["HR_READ"] as never[],
  areaIds: [],
  branchIds: [branchId],
};

describe("HR branch isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    access.mockResolvedValue(hrContext);
    db.branch.findMany.mockResolvedValue([{ id: branchId }]);

    db.user.count.mockResolvedValue(0);
    db.user.findMany.mockResolvedValue([] as never);

    db.volunteer.count.mockResolvedValue(0);
    db.volunteer.findMany.mockResolvedValue([] as never);

    db.volunteerApplication.count.mockResolvedValue(0);
    db.volunteerApplication.findMany.mockResolvedValue([] as never);

    db.project.count.mockResolvedValue(0);
    db.project.findMany.mockResolvedValue([] as never);

    db.allowanceRequest.groupBy.mockResolvedValue([] as never);

    db.auditLog.count.mockResolvedValue(0);
    db.auditLog.findMany.mockResolvedValue([] as never);
  });

  it("restricts staff queries to the HR officer's branch", async () => {
    await getHrStaff("hr-1", 1, 20, undefined);

    expect(db.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          assignments: {
            some: {
              revokedAt: null,
              branchId: { in: [branchId] },
            },
          },
        }),
      }),
    );
  });

  it("restricts volunteer queries to the HR officer's branch", async () => {
    await getHrVolunteers("hr-1", 1, 20, undefined);

    expect(db.volunteer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          application: {
            is: {
              preferredBranchId: { in: [branchId] },
            },
          },
        }),
      }),
    );
  });

  it("restricts application queries to the HR officer's branch", async () => {
    await getHrApplications("hr-1", 1, 20, undefined);

    expect(db.volunteerApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          preferredBranchId: { in: [branchId] },
        }),
      }),
    );
  });

  it("restricts project queries to the HR officer's branch", async () => {
    await getHrProjects("hr-1", 1, 20, undefined);

    expect(db.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            {
              volunteerAssignments: {
                some: {
                  branchId: { in: ["branch-1"] },
                },
              },
            },
            {
              createdBy: {
                is: {
                  assignments: {
                    some: {
                      revokedAt: null,
                      branchId: { in: ["branch-1"] },
                    },
                  },
                },
              },
            },
          ],
        },
      }),
    );
  });

  it("restricts financial queries to the HR officer's branch", async () => {
    await getHrFinanceOverview("hr-1");

    expect(db.allowanceRequest.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          volunteer: {
            assignments: {
              some: {
                branchId: { in: [branchId] },
              },
            },
          },
        }),
      }),
    );
  });

  it("restricts audit logs to the HR officer's branch", async () => {
    await getHrAuditLogs("hr-1", 1, 20, undefined);

    const call = db.auditLog.findMany.mock.calls[0]?.[0];

    expect(call).toBeDefined();

    expect(call.where.OR).toHaveLength(2);

    expect(call.where.OR[0]).toMatchObject({
      targetUserId: null,
      actor: {
        is: {
          assignments: {
            some: {
              revokedAt: null,
              branchId: { in: [branchId] },
            },
          },
        },
      },
    });

    expect(call.where.OR[1]).toMatchObject({
      targetUser: {
        is: {
          assignments: {
            some: {
              revokedAt: null,
              branchId: { in: [branchId] },
            },
          },
        },
      },
    });
  });
});
