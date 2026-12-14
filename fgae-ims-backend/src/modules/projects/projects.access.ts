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
