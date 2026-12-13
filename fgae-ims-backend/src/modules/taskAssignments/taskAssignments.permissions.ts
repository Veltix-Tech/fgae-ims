import type { PermissionChecker } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

export const taskAssignmentWritePermissionChecker: PermissionChecker = (
  userId,
) => {
  return permissionChecker(userId, PERMISSIONS.TASK_ASSIGN);
};

export const volunteerTaskStatusPermissionChecker: PermissionChecker = (
  userId,
) => {
  return permissionChecker(userId, PERMISSIONS.TASK_STATUS_UPDATE);
};
