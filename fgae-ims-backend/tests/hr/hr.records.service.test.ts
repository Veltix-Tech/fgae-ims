
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  userCount: vi.fn(),
  userFindMany: vi.fn(),
  volunteerCount: vi.fn(),
  volunteerFindMany: vi.fn(),
}));

vi.mock("../../src/config/db.js", () => ({
  default: {
    user: {
      count: mocks.userCount,
      findMany: mocks.userFindMany,
    },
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
  getHrVolunteers,
} from "../../src/modules/hr/hr.service.js";

const mockedAccess = vi.mocked(loadAccessContext);

const hrContext = {
  role: "HR_OFFICER",
  rolePermissions: ["HR_READ"] as never[],
  areaIds: ["area-1"],
  branchIds: [],
};

describe("HR staff and volunteer oversight", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedAccess.mockResolvedValue(hrContext);
  });

  it("returns paginated staff records", async () => {
    mocks.userCount.mockResolvedValue(1);
    mocks.userFindMany.mockResolvedValue([]);

    const result = await getHrStaff(
      "user-1",
      "1",
      "20",
      undefined,
    );

    expect(result.pagination.total).toBe(1);
    expect(result.pagination.page).toBe(1);
    expect(mocks.userFindMany).toHaveBeenCalled();
  });

  it("returns paginated volunteer records", async () => {
    mocks.volunteerCount.mockResolvedValue(2);
    mocks.volunteerFindMany.mockResolvedValue([]);

    const result = await getHrVolunteers(
      "user-1",
      "1",
      "20",
      undefined,
    );

    expect(result.pagination.total).toBe(2);
    expect(mocks.volunteerFindMany).toHaveBeenCalled();
  });

  it("rejects users without access context", async () => {
    mockedAccess.mockResolvedValue(null);

    await expect(
      getHrStaff("user-1", 1, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 403 });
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
    await expect(
      getHrStaff("user-1", 0, 20, undefined),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      getHrVolunteers("user-1", 1, 101, undefined),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
