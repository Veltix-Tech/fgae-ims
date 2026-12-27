import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { validate } from "../../middleware/validate.js";
import { approveProjectRequestSchema, rejectProjectRequestSchema } from "./volunteerProjectRequests.schema.js";
import { approveRequest, getRequest, listRequests, rejectRequest } from "./volunteerProjectRequests.controller.js";

const router = Router();
const read = [authenticate, authorize(PERMISSIONS.VOLUNTEER_READ, permissionChecker)];
const write = [authenticate, authorize(PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT, permissionChecker)];

router.get("/", ...read, listRequests);
router.get("/:id", ...read, getRequest);
router.post("/:id/approve", ...write, validate(approveProjectRequestSchema), approveRequest);
router.post("/:id/reject", ...write, validate(rejectProjectRequestSchema), rejectRequest);

export default router;
