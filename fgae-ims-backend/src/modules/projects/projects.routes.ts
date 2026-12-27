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
  projectRejectPermissionChecker,
  taskReadPermissionChecker,
  taskCreatePermissionChecker,
  taskUpdatePermissionChecker,
} from "./projects.permissions.js";
import {
  createProjectSchema,
  updateProjectSchema,
  createProjectTaskSchema,
  updateProjectTaskBodySchema,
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
    "/:projectId/approve",
    authorize(PERMISSIONS.PROJECT_APPROVE, projectReviewPermissionChecker),
    controller.approve,
  );

  router.post(
    "/:projectId/reject",
    authorize(PERMISSIONS.PROJECT_REJECT, projectRejectPermissionChecker),
    controller.reject,
  );

  router.get(
    "/:projectId/tasks",
    authorize(PERMISSIONS.TASK_READ, taskReadPermissionChecker),
    controller.listTasks,
  );

  router.post(
    "/:projectId/tasks",
    authorize(PERMISSIONS.TASK_CREATE, taskCreatePermissionChecker),
    validate(createProjectTaskSchema),
    controller.createTask,
  );

  router.patch(
    "/:projectId/tasks/:taskId",
    authorize(PERMISSIONS.TASK_UPDATE, taskUpdatePermissionChecker),
    validate(updateProjectTaskBodySchema),
    controller.updateTask,
  );

  return router;
};
