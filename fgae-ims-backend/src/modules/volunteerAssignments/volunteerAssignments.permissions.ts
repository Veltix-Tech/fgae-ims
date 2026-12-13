import type { PermissionChecker } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

export const deploymentWritePermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT);
};
