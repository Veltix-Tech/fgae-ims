import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permissionChecker: vi.fn(),
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  permissionChecker: mocks.permissionChecker,
}));

import { deploymentWritePermissionChecker } from "../../../src/modules/volunteerAssignments/volunteerAssignments.permissions.js";

describe("volunteer deployment write permission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows users with TASK_ASSIGN", async () => {
    mocks.permissionChecker.mockResolvedValueOnce(true);

    await expect(
      deploymentWritePermissionChecker("user-id"),
    ).resolves.toBe(true);
    expect(mocks.permissionChecker).toHaveBeenCalledOnce();
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "user-id",
      "task:assign",
    );
  });

  it("allows users with VOLUNTEER_UPDATE", async () => {
    mocks.permissionChecker
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(
      deploymentWritePermissionChecker("user-id"),
    ).resolves.toBe(true);
    expect(mocks.permissionChecker).toHaveBeenCalledTimes(2);
    expect(mocks.permissionChecker).toHaveBeenLastCalledWith(
      "user-id",
      "volunteer:update",
    );
  });

  it("denies users without either existing permission", async () => {
    mocks.permissionChecker.mockResolvedValue(false);

    await expect(
      deploymentWritePermissionChecker("user-id"),
    ).resolves.toBe(false);
    expect(mocks.permissionChecker).toHaveBeenCalledTimes(2);
  });
});
