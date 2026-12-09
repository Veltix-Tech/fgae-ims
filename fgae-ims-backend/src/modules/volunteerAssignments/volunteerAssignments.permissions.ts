import type { PermissionChecker } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

export const deploymentWritePermissionChecker: PermissionChecker =
  async (userId) => {
    if (await permissionChecker(userId, PERMISSIONS.TASK_ASSIGN)) {
      return true;
    }
    return permissionChecker(
      userId,
      PERMISSIONS.VOLUNTEER_UPDATE,
    );
  };
