import { describe, expect, it, vi } from "vitest";
import {
  projectCreatePermissionChecker,
  projectUpdatePermissionChecker,
  projectSubmitPermissionChecker,
  projectReviewPermissionChecker,
  projectReadPermissionChecker,
  projectRejectPermissionChecker,
} from "../../../src/modules/projects/projects.permissions.js";
import { permissionChecker } from "../../../src/modules/auth/accessService.js";
import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  permissionChecker: vi.fn(),
}));

describe("Project permissions", () => {
  const cases = [
    [projectCreatePermissionChecker, PERMISSIONS.PROJECT_CREATE],
    [projectUpdatePermissionChecker, PERMISSIONS.PROJECT_UPDATE],
    [projectSubmitPermissionChecker, PERMISSIONS.PROJECT_SUBMIT],
    [projectReviewPermissionChecker, PERMISSIONS.PROJECT_APPROVE],
    [projectReadPermissionChecker, PERMISSIONS.PROJECT_READ],
    [projectRejectPermissionChecker, PERMISSIONS.PROJECT_REJECT],
  ] as const;

  it.each(cases)(
    "checks the required permission",
    async (checker, permission) => {
      vi.mocked(permissionChecker).mockResolvedValue(true);

      await expect(checker("user-123", permission)).resolves.toBe(true);

      expect(permissionChecker).toHaveBeenCalledWith("user-123", permission);
    },
  );

  it.each(cases)(
    "denies users without the required permission",
    async (checker, permission) => {
      vi.mocked(permissionChecker).mockResolvedValue(false);

      await expect(checker("user-123", permission)).resolves.toBe(false);
    },
  );
});
