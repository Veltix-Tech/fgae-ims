import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";

import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

import {
  getDashboard,
  getStaff,
  getVolunteers,
  getApplications,
  getProjects,
  getFinanceOverview,
  getAuditLogs,
} from "./hr.controller.js";

const router = Router();

router.use(authenticate);

router.use(
  authorize(PERMISSIONS.HR_READ, permissionChecker),
);

router.get("/dashboard", getDashboard);
router.get("/staff", getStaff);
router.get("/volunteers", getVolunteers);
router.get("/applications", getApplications);
router.get("/projects", getProjects);
router.get("/finance", getFinanceOverview);
router.get("/audit-logs", getAuditLogs);

export default router;