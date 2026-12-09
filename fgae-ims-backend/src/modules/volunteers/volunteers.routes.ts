
import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";

import { PERMISSIONS } from "../auth/permissions.js";
import { publicVolunteerApplicationLimiter } from "../../config/rateLimit.js";

import { hasPermission } from "./volunteers.permissions.js";

import {
  createApplicationSchema,
} from "./volunteers.schema.js";

import {
  submitPublicApplication,
  submitStaffApplication,
  getApplications,
  getApplication,
  getDepartments,
} from "./volunteers.controller.js";

const router = Router();

// ==========================================
// PUBLIC DEPARTMENT OPTIONS
// ==========================================

router.get("/departments", getDepartments);

// ==========================================
// PUBLIC APPLICATION SUBMISSION
// ==========================================

router.post(
  "/applications",
  publicVolunteerApplicationLimiter,
  validate(createApplicationSchema),
  submitPublicApplication
);

// ==========================================
// STAFF-ASSISTED APPLICATION SUBMISSION
// ==========================================

router.post(
  "/applications/staff-assisted",
  authenticate,
  authorize(
    PERMISSIONS.VOLUNTEER_CREATE,
    hasPermission
  ),
  validate(createApplicationSchema),
  submitStaffApplication
);

// ==========================================
// GET ALL APPLICATIONS
// ==========================================

router.get(
  "/applications",
  authenticate,
  authorize(
    PERMISSIONS.VOLUNTEER_READ,
    hasPermission
  ),
  getApplications
);

// ==========================================
// GET APPLICATION BY ID
// ==========================================

router.get(
  "/applications/:id",
  authenticate,
  authorize(
    PERMISSIONS.VOLUNTEER_READ,
    hasPermission
  ),
  getApplication
);

export default router;
