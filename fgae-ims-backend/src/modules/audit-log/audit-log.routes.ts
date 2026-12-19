import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { getAuditLog, listAuditLogs } from "./audit-log.controller.js";

const router = Router();

router.use(authenticate);
router.use(authorize(PERMISSIONS.AUDIT_LOG_READ, permissionChecker));

router.get("/", listAuditLogs);
router.get("/:id", getAuditLog);

export default router;
