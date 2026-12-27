import type { UserAccessContext } from "../auth/accessPolicy.js";
import { hasScopeAccess } from "../auth/accessPolicy.js";

/**
 * Checks whether a user can access a project
 * using the project's trusted database areaId.
 */
export const canAccessProject = (
  context: UserAccessContext,
  projectAreaId: string,
): boolean => {
  return hasScopeAccess(context, "AREA", projectAreaId);
};

/**
 * Checks whether a user can create a project
 * in the requested area.
 */
export const canCreateProjectInArea = (
  context: UserAccessContext,
  areaId: string,
): boolean => {
  return hasScopeAccess(context, "AREA", areaId);
};

/**
 * Branch scope for one project. A Project Manager is limited to the
 * branches they are assigned to; area-level roles see their whole area.
 */
export const canAccessProjectBranch = (
  context: UserAccessContext,
  branchId: string,
  areaId: string,
): boolean => {
  if (context.role === "SUPER_ADMIN") return true;
  if (context.branchIds.includes(branchId)) return true;
  if (context.role === "PROJECT_MANAGER") return false;
  return context.areaIds.includes(areaId);
};

export const canCreateProjectInBranch = canAccessProjectBranch;