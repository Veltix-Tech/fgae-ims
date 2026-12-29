import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/config/db.js", () => ({
  default: {
    branch: { findMany: vi.fn() },
    volunteerApplication: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    project: {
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
  getHrApplications,
  getHrProjects,
} from "../../src/modules/hr/hr.service.js";

const db = vi.mocked(prisma, true);
const access = vi.mocked(loadAccessContext);

const hrContext = {
  role: "HR_OFFICER",
  rolePermissions: ["HR_READ"] as never[],
  areaIds: [],
  branchIds: ["branch-1"],
};

describe("HR application and project monitoring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.mockResolvedValue(hrContext);
    db.branch.findMany.mockResolvedValue([{ id: "branch-1" }]);
  });

  it("returns paginated applications", async () => {
    db.volunteerApplication.count.mockResolvedValue(3);
    db.volunteerApplication.findMany.mockResolvedValue([] as never);

    const result = await getHrApplications("user-1", 1, 20, undefined);

    expect(result.pagination.total).toBe(3);
    expect(db.volunteerApplication.findMany).toHaveBeenCalled();
  });

  it("returns paginated projects", async () => {
    db.project.count.mockResolvedValue(2);
    db.project.findMany.mockResolvedValue([] as never);

    const result = await getHrProjects("user-1", 1, 20, undefined);

    expect(result.pagination.total).toBe(2);
    expect(db.project.findMany).toHaveBeenCalled();
  });

  it("rejects users without access context", async () => {
    access.mockResolvedValue(null);

    await expect(
      getHrApplications("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      getHrProjects("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects users without an assigned branch", async () => {
    access.mockResolvedValue({
      ...hrContext,
      branchIds: [],
    });
    db.branch.findMany.mockReset();
    db.branch.findMany.mockResolvedValue([]);

    await expect(
      getHrApplications("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      getHrProjects("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects invalid pagination", async () => {
    await expect(
      getHrProjects("user-1", 1, 101, undefined),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
