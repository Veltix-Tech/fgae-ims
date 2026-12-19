import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { validate } from "../../middleware/validate.js";
import { assignTaskSupervisorSchema } from "./taskDelegation.schema.js";
import { taskDelegationController } from "./taskDelegation.controller.js";

const router = Router();

router.use(authenticate);

router.get(
  "/supervised",
  authorize(PERMISSIONS.TASK_READ, permissionChecker),
  taskDelegationController.listMyTasks,
);
router.get(
  "/:taskId/supervisor-assignments",
  authorize(PERMISSIONS.TASK_READ, permissionChecker),
  taskDelegationController.listSupervisors,
);
router.post(
  "/:taskId/supervisor-assignments",
  authorize(PERMISSIONS.TASK_SUPERVISOR_ASSIGN, permissionChecker),
  validate(assignTaskSupervisorSchema),
  taskDelegationController.assignSupervisor,
);
router.get(
  "/:taskId/eligible-volunteers",
  authorize(PERMISSIONS.TASK_ASSIGN, permissionChecker),
  taskDelegationController.listEligibleVolunteers,
);

export default router;
