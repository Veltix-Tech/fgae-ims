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

  router.get("/", guards.requireTaskRead, handle(controller.list));
  router.get("/:id", guards.requireTaskRead, handle(controller.getById));
  router.patch(
    "/:id/status",
    guards.requireVolunteerTaskStatusUpdate,
    handle(controller.updateStatus),
  );

  return router;
};

export default createTaskAssignmentRoutes;
