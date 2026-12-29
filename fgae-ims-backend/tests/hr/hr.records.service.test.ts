import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  branchFindMany: vi.fn(),
  userCount: vi.fn(),
  userFindMany: vi.fn(),
  userFindFirst: vi.fn(),
  volunteerCount: vi.fn(),
  volunteerFindMany: vi.fn(),
}));

vi.mock("../../src/config/db.js", () => ({
  default: {
    user: {
      count: mocks.userCount,
      findMany: mocks.userFindMany,
      findFirst: mocks.userFindFirst,
    },
    branch: { findMany: mocks.branchFindMany },
    volunteer: {
      count: mocks.volunteerCount,
      findMany: mocks.volunteerFindMany,
    },
  },
}));

vi.mock("../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: vi.fn(),
}));

import { loadAccessContext } from "../../src/modules/auth/accessService.js";
import {
  getHrStaff,
  getHrStaffMember,
  getHrVolunteers,
} from "../../src/modules/hr/hr.service.js";

const mockedAccess = vi.mocked(loadAccessContext);

const hrContext = {
  role: "HR_OFFICER",
  rolePermissions: ["HR_READ"] as never[],
  areaIds: [],
  branchIds: ["branch-1"],
};

describe("HR staff and volunteer oversight", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.branchFindMany.mockResolvedValue([{ id: "branch-1" }]);

    mockedAccess.mockResolvedValue(hrContext);
  });

  it("returns paginated staff records", async () => {
    mocks.userCount.mockResolvedValue(1);
    mocks.userFindMany.mockResolvedValue([]);

    const result = await getHrStaff("user-1", "1", "20", undefined);

    expect(result.pagination.total).toBe(1);
    expect(result.pagination.page).toBe(1);
    expect(mocks.userFindMany).toHaveBeenCalled();
  });

  it("returns paginated volunteer records", async () => {
    mocks.volunteerCount.mockResolvedValue(2);
    mocks.volunteerFindMany.mockResolvedValue([]);

    const result = await getHrVolunteers("user-1", "1", "20", undefined);

    expect(result.pagination.total).toBe(2);
    expect(mocks.volunteerFindMany).toHaveBeenCalled();
  });

  it("returns a staff detail record inside the HR branch scope", async () => {
    mocks.userFindFirst.mockResolvedValue({
      id: "staff-1",
      firstName: "Staff",
      middleName: null,
      lastName: "Member",
      email: "staff@example.test",
      phone: null,
      status: "ACTIVE",
      createdAt: new Date("2026-12-28T00:00:00.000Z"),
      roleAssignments: [
        { role: { code: "PROJECT_MANAGER", name: "Project Manager" } },
      ],
      assignments: [
        {
          organizationId: "org-1",
          area: { id: "area-1", name: "Area 1", code: "A1" },
          branchId: "branch-1",
          branchIdRelation: { id: "branch-1", name: "Branch 1" },
        },
      ],
    });

    const result = await getHrStaffMember("user-1", "staff-1");

    expect(result).toMatchObject({
      id: "staff-1",
      email: "staff@example.test",
    });
    expect(mocks.userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "staff-1",
          assignments: {
            some: { revokedAt: null, branchId: { in: ["branch-1"] } },
          },
        }),
      }),
    );
  });

  it("rejects users without access context", async () => {
    mockedAccess.mockResolvedValue(null);

    await expect(getHrStaff("user-1", 1, 20, undefined)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects non-HR users", async () => {
    mockedAccess.mockResolvedValue({
      ...hrContext,
      role: "FINANCE_OFFICER",
    });

    await expect(
      getHrVolunteers("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects invalid pagination", async () => {
    await expect(getHrStaff("user-1", 0, 20, undefined)).rejects.toMatchObject({
      statusCode: 400,
    });

    await expect(
      getHrVolunteers("user-1", 1, 101, undefined),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
