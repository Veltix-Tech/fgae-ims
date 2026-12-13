import { describe, expect, it, vi } from "vitest";
import { deploymentWritePermissionChecker } from "../../../src/modules/volunteerAssignments/volunteerAssignments.permissions.js";
import { permissionChecker } from "../../../src/modules/auth/accessService.js";
import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  permissionChecker: vi.fn(),
}));

describe("Volunteer deployment permissions", () => {
  it("allows users with VOLUNTEER_ASSIGN_TO_PROJECT", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(true);

    await expect(deploymentWritePermissionChecker("user-123")).resolves.toBe(
      true,
    );

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT,
    );
  });

  it("denies users without VOLUNTEER_ASSIGN_TO_PROJECT", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(false);

    await expect(deploymentWritePermissionChecker("user-123")).resolves.toBe(
      false,
    );

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT,
    );
  });
});
