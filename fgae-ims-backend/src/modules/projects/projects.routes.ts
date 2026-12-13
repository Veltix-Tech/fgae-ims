import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { permissionChecker } from "../auth/accessService.js";
import {
  projectCreatePermissionChecker,
  projectUpdatePermissionChecker,
  projectSubmitPermissionChecker,
  projectReviewPermissionChecker,
  projectReadPermissionChecker,
} from "./projects.permissions.js";
import {
  createProjectSchema,
  updateProjectSchema,
  reviewProjectSchema,
} from "./projects.schema.js";
import type { ProjectService } from "./projects.service.js";
import { createProjectController } from "./projects.controller.js";

export const createProjectRoutes = (service: ProjectService) => {
  const router = Router();
  const controller = createProjectController(service);

  router.use(authenticate);

  router.get(
    "/",
    authorize(PERMISSIONS.PROJECT_READ, projectReadPermissionChecker),
    controller.list,
  );

  router.get(
    "/:projectId",
    authorize(PERMISSIONS.PROJECT_READ, projectReadPermissionChecker),
    controller.getById,
  );

  router.post(
    "/",
    authorize(PERMISSIONS.PROJECT_CREATE, projectCreatePermissionChecker),
    validate(createProjectSchema),
    controller.create,
  );

  router.patch(
    "/:projectId",
    authorize(PERMISSIONS.PROJECT_UPDATE, projectUpdatePermissionChecker),
    validate(updateProjectSchema),
    controller.update,
  );

  router.post(
    "/:projectId/submit",
    authorize(PERMISSIONS.PROJECT_SUBMIT, projectSubmitPermissionChecker),
    controller.submit,
  );

  router.post(
    "/:projectId/review",
    authorize(PERMISSIONS.PROJECT_APPROVE, projectReviewPermissionChecker),
    validate(reviewProjectSchema),
    controller.review,
  );

  return router;
};
