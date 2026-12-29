import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { deploymentWritePermissionChecker } from "./volunteerAssignments.permissions.js";
import {
  createVolunteerAssignmentSchema,
  terminateVolunteerAssignmentBodySchema,
  updateVolunteerAssignmentSchema,
} from "./volunteerAssignments.schema.js";
import {
  completeAssignment,
  createAssignment,
  getAssignment,
  listAssignments,
  listAssignmentFacilities,
  listAssignmentSupervisors,
  listProjectAssignments,
  listSupervisorAssignments,
  patchAssignment,
  terminateAssignment,
} from "./volunteerAssignments.controller.js";

const requireReadAccess = [
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_READ, permissionChecker),
];
const requireWriteAccess = [
  authenticate,
  authorize(
    PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT,
    deploymentWritePermissionChecker,
  ),
];

const router = Router();

router.post(
  "/volunteer-assignments",
  ...requireWriteAccess,
  validate(createVolunteerAssignmentSchema),
  createAssignment,
);
router.get("/volunteer-assignments", ...requireReadAccess, listAssignments);
router.get(
  "/volunteer-assignments/facilities",
  ...requireWriteAccess,
  listAssignmentFacilities,
);
router.get(
  "/volunteer-assignments/supervisors",
  ...requireWriteAccess,
  listAssignmentSupervisors,
);
router.get("/volunteer-assignments/:id", ...requireReadAccess, getAssignment);
router.patch(
  "/volunteer-assignments/:id",
  ...requireWriteAccess,
  validate(updateVolunteerAssignmentSchema),
  patchAssignment,
);
router.patch(
  "/volunteer-assignments/:id/complete",
  ...requireWriteAccess,
  completeAssignment,
);
router.patch(
  "/volunteer-assignments/:id/terminate",
  ...requireWriteAccess,
  validate(terminateVolunteerAssignmentBodySchema),
  terminateAssignment,
);
router.get(
  "/projects/:projectId/volunteer-assignments",
  ...requireReadAccess,
  listProjectAssignments,
);
router.get(
  "/supervisors/:supervisorId/volunteer-assignments",
  ...requireReadAccess,
  listSupervisorAssignments,
);

export default router;
