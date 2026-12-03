import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../../src/utils/AppError.js";

const { prismaMock, loadAccessContextMock } = vi.hoisted(() => ({
  prismaMock: {
    user: { count: vi.fn() },
    volunteer: { count: vi.fn() },
    volunteerApplication: { count: vi.fn() },
    project: { count: vi.fn() },
    projectBudgetAllocation: { count: vi.fn() },
    allowanceRequest: { count: vi.fn() },
  },
  loadAccessContextMock: vi.fn(),
}));

vi.mock("../../src/config/db.js", () => ({
  default: prismaMock,
}));

vi.mock("../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: loadAccessContextMock,
}));

import { getHrDashboard } from "../../src/modules/hr/hr.service.js";

describe("HR dashboard service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    prismaMock.user.count.mockResolvedValue(10);
    prismaMock.volunteer.count.mockResolvedValue(20);
    prismaMock.volunteerApplication.count.mockResolvedValue(5);
    prismaMock.project.count.mockResolvedValue(3);
    prismaMock.projectBudgetAllocation.count.mockResolvedValue(4);
    prismaMock.allowanceRequest.count.mockResolvedValue(6);
  });

  it("returns dashboard counts for an HR officer's assigned area", async () => {
    loadAccessContextMock.mockResolvedValue({
      role: "HR_OFFICER",
      rolePermissions: ["HR_READ"],
      areaIds: ["area-1"],
      branchIds: [],
    });

    const result = await getHrDashboard("user-1");

    expect(result).toEqual({
      staff: 10,
      volunteers: 20,
      applications: 5,
      projects: 3,
      budgetAllocations: 4,
      allowanceRequests: 6,
    });

    expect(prismaMock.project.count).toHaveBeenCalledWith({
      where: {
        areaId: { in: ["area-1"] },
      },
    });

    expect(prismaMock.volunteer.count).toHaveBeenCalledWith({
  where: {
    application: {
      is: {
        preferredBranch: {
          is: {
            areaId: {
              in: ["area-1"],
            },
          },
        },
      },
    },
  },
});
  });

  it("rejects users without an access context", async () => {
    loadAccessContextMock.mockResolvedValue(null);

    await expect(
      getHrDashboard("user-1"),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("rejects users who are not HR officers or Super Admins", async () => {
    loadAccessContextMock.mockResolvedValue({
      role: "FINANCE_OFFICER",
      rolePermissions: [],
      areaIds: ["area-1"],
      branchIds: [],
    });

    await expect(
      getHrDashboard("user-1"),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("rejects HR officers without an assigned area", async () => {
    loadAccessContextMock.mockResolvedValue({
      role: "HR_OFFICER",
      rolePermissions: ["HR_READ"],
      areaIds: [],
      branchIds: [],
    });

    await expect(
      getHrDashboard("user-1"),
    ).rejects.toBeInstanceOf(AppError);

    expect(prismaMock.project.count).not.toHaveBeenCalled();
  });

  it("allows Super Admin to view organization-wide counts", async () => {
    loadAccessContextMock.mockResolvedValue({
      role: "SUPER_ADMIN",
      rolePermissions: [],
      areaIds: [],
      branchIds: [],
    });

    const result = await getHrDashboard("admin-1");

    expect(result.projects).toBe(3);

    expect(prismaMock.project.count).toHaveBeenCalledWith({
      where: {},
    });

    expect(prismaMock.volunteerApplication.count).toHaveBeenCalledWith({
      where: {},
    });
  });
});