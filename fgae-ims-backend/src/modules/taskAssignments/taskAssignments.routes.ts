import { Router, type RequestHandler } from "express";
import { authenticate } from "../../middleware/authenticate.js";

import type { TaskAssignmentService } from "./taskAssignments.service.js";
import { createTaskAssignmentController } from "./taskAssignments.controller.js";

export interface TaskAssignmentRouteGuards {
  requireTaskRead: RequestHandler;
  requireTaskAssign: RequestHandler;
  requireVolunteerTaskStatusUpdate: RequestHandler;
}

export const createTaskAssignmentRoutes = (
  service: TaskAssignmentService,
  guards: TaskAssignmentRouteGuards,
) => {
  const router = Router();
  const controller = createTaskAssignmentController(service);
  router.use(authenticate);

  const handle = (
    action: (
      req: Parameters<RequestHandler>[0],
      res: Parameters<RequestHandler>[1],
    ) => Promise<unknown>,
  ): RequestHandler => {
    return (req, res, next) => {
      void action(req, res).catch(next);
    };
  };

  router.post("/", guards.requireTaskAssign, handle(controller.create));

const withAuthentication = (authorization: RequestHandler): RequestHandler => {
  return (req, res, next) => {
    authenticate(req, res, (error) => {
      if (error) return next(error);
      authorization(req, res, next);
    });
  };
};

const requireTaskRead = withAuthentication(
  authorize(PERMISSIONS.TASK_READ, permissionChecker),
);

const requireTaskAssign = withAuthentication(
  authorize(PERMISSIONS.TASK_ASSIGN, taskAssignmentWritePermissionChecker),
);

const requireVolunteerTaskStatusUpdate = withAuthentication(
  authorize(
    PERMISSIONS.TASK_STATUS_UPDATE,
    volunteerTaskStatusPermissionChecker,
  ),
);

const router = Router();

const handle = (
  action: (
    req: Parameters<RequestHandler>[0],
    res: Parameters<RequestHandler>[1],
  ) => Promise<unknown>,
): RequestHandler => {
  return (req, res, next) => {
    void action(req, res).catch(next);
  };
};

router.post("/", requireTaskAssign, handle(controller.create));
router.get("/", requireTaskRead, handle(controller.list));
router.get("/:id", requireTaskRead, handle(controller.getById));
router.patch(
  "/:id/status",
  requireVolunteerTaskStatusUpdate,
  handle(controller.updateStatus),
);

export default router;
