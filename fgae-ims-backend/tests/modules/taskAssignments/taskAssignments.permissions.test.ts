import { describe, expect, it, vi } from "vitest";
import {
  taskAssignmentWritePermissionChecker,
  volunteerTaskStatusPermissionChecker,
} from "../../../src/modules/taskAssignments/taskAssignments.permissions.js";
import { permissionChecker } from "../../../src/modules/auth/accessService.js";
import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  permissionChecker: vi.fn(),
}));

describe("Task assignment permissions", () => {
  it("allows users with TASK_ASSIGN to assign tasks", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(true);

    await expect(
      taskAssignmentWritePermissionChecker("user-123", PERMISSIONS.TASK_ASSIGN),
    ).resolves.toBe(true);

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.TASK_ASSIGN,
    );
  });

  it("denies users without TASK_ASSIGN", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(false);

    await expect(
      taskAssignmentWritePermissionChecker("user-123", PERMISSIONS.TASK_ASSIGN),
    ).resolves.toBe(false);

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.TASK_ASSIGN,
    );
  });

  it("allows users with TASK_STATUS_UPDATE to update task status", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(true);

    await expect(
      volunteerTaskStatusPermissionChecker(
        "user-123",
        PERMISSIONS.TASK_STATUS_UPDATE,
      ),
    ).resolves.toBe(true);

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.TASK_STATUS_UPDATE,
    );
  });

  it("denies users without TASK_STATUS_UPDATE", async () => {
    vi.mocked(permissionChecker).mockResolvedValue(false);

    await expect(
      volunteerTaskStatusPermissionChecker(
        "user-123",
        PERMISSIONS.TASK_STATUS_UPDATE,
      ),
    ).resolves.toBe(false);

    expect(permissionChecker).toHaveBeenCalledWith(
      "user-123",
      PERMISSIONS.TASK_STATUS_UPDATE,
    );
  });
});
