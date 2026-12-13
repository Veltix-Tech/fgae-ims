import type { UserAccessContext } from "../auth/accessPolicy.js";
import { hasScopeAccess } from "../auth/accessPolicy.js";

/**
 * Checks whether a supervisor can access the volunteer deployment.
 * Both IDs must come from trusted database records.
 */
export const canAccessVolunteerDeployment = (
  context: UserAccessContext,
  branchId: string,
  areaId: string,
): boolean => {
  return hasScopeAccess(context, "BRANCH", branchId, areaId);
};
