import type { PermissionChecker } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

export const projectCreatePermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_CREATE);
};

export const projectUpdatePermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_UPDATE);
};

export const projectSubmitPermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_SUBMIT);
};

export const projectReviewPermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_APPROVE);
};

export const projectReadPermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_READ);
};

export const projectRejectPermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.PROJECT_REJECT);
};

export const taskReadPermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.TASK_READ);
};

export const taskCreatePermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.TASK_CREATE);
};

export const taskUpdatePermissionChecker: PermissionChecker = (userId) => {
  return permissionChecker(userId, PERMISSIONS.TASK_UPDATE);
};
