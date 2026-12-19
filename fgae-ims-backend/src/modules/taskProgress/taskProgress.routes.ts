import express, { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { taskProgressController } from "./taskProgress.controller.js";
import {
  createTaskProgressSchema,
  reviewTaskProgressSchema,
} from "./taskProgress.schema.js";

const router = Router();

router.use(authenticate);

router.get(
  "/task-progress/my",
  authorize(PERMISSIONS.TASK_PROGRESS_SUBMIT, permissionChecker),
  taskProgressController.listMine,
);
router.post(
  "/task-assignments/:taskAssignmentId/progress",
  authorize(PERMISSIONS.TASK_PROGRESS_SUBMIT, permissionChecker),
  validate(createTaskProgressSchema),
  taskProgressController.submit,
);
router.get(
  "/task-assignments/:taskAssignmentId/progress",
  authorize(PERMISSIONS.TASK_READ, permissionChecker),
  taskProgressController.list,
);
router.post(
  "/task-progress/:submissionId/review",
  authorize(PERMISSIONS.TASK_PROGRESS_REVIEW, permissionChecker),
  validate(reviewTaskProgressSchema),
  taskProgressController.review,
);
router.post(
  "/task-progress/:submissionId/evidence",
  authorize(PERMISSIONS.TASK_PROGRESS_SUBMIT, permissionChecker),
  express.raw({
    type: ["application/pdf", "image/jpeg", "image/png"],
    limit: "10mb",
  }),
  taskProgressController.uploadEvidence,
);
router.get(
  "/task-progress/evidence/:evidenceId",
  authorize(PERMISSIONS.TASK_READ, permissionChecker),
  taskProgressController.downloadEvidence,
);

export default router;
