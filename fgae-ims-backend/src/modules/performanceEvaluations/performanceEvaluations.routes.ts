import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { performanceEvaluationsController } from "./performanceEvaluations.controller.js";
import type { PermissionChecker } from "../../middleware/authorize.js";
import {
  createEvaluationSchema,
  listEvaluationsQuerySchema,
  reviewEvaluationSchema,
} from "./performanceEvaluations.schema.js";

const router = Router();
const evaluationReadPermissionChecker: PermissionChecker = async (userId) =>
  (await permissionChecker(userId, PERMISSIONS.TASK_EVALUATION_READ)) ||
  permissionChecker(userId, PERMISSIONS.TASK_EVALUATION_OWN_READ);

router.use(authenticate);

router.post(
  "/task-assignments/:taskAssignmentId/evaluations",
  authorize(PERMISSIONS.TASK_EVALUATION_CREATE, permissionChecker),
  validate(createEvaluationSchema),
  performanceEvaluationsController.submit,
);
router.get(
  "/performance-evaluations/my",
  authorize(PERMISSIONS.TASK_EVALUATION_OWN_READ, permissionChecker),
  performanceEvaluationsController.listMine,
);
router.get(
  "/performance-evaluations",
  authorize(PERMISSIONS.TASK_EVALUATION_READ, permissionChecker),
  validate(listEvaluationsQuerySchema),
  performanceEvaluationsController.list,
);
router.get(
  "/performance-evaluations/:evaluationId",
  authorize(
    PERMISSIONS.TASK_EVALUATION_READ,
    evaluationReadPermissionChecker,
  ),
  performanceEvaluationsController.get,
);
router.post(
  "/performance-evaluations/:evaluationId/review",
  authorize(PERMISSIONS.TASK_EVALUATION_CONFIRM, permissionChecker),
  validate(reviewEvaluationSchema),
  performanceEvaluationsController.review,
);
router.get(
  "/performance-reports/volunteers/:volunteerId",
  authorize(PERMISSIONS.TASK_PERFORMANCE_REPORT, permissionChecker),
  performanceEvaluationsController.summary,
);

export default router;
