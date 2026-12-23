import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";

import { PERMISSIONS } from "../auth/permissions.js";
import { publicVolunteerApplicationLimiter } from "../../config/rateLimit.js";

import { hasPermission } from "./volunteers.permissions.js";

import { createApplicationSchema } from "./volunteers.schema.js";

import {
  submitPublicApplication,
  submitStaffApplication,
  getApplications,
  getApplication,
  getDepartments,
  getProjectOptions,
} from "./volunteers.controller.js";
import { authenticate as profileAuthenticate } from "../../middleware/authenticate.js";
import { authorize as profileAuthorize } from "../../middleware/authorize.js";
import { getVolunteerProfileController, listVolunteerProfilesController } from "./volunteerProfile.controller.js";

const router = Router();

// ==========================================
// PUBLIC DEPARTMENT OPTIONS
// ==========================================

router.get("/departments", getDepartments);
router.get("/projects/options", getProjectOptions);

router.get(
  "/profiles",
  profileAuthenticate,
  profileAuthorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  listVolunteerProfilesController,
);
router.get(
  "/profiles/unassigned",
  profileAuthenticate,
  profileAuthorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  (req, _res, next) => {
    req.query.unassignedOnly = "true";
    next();
  },
  listVolunteerProfilesController,
);
router.get(
  "/profiles/:id",
  profileAuthenticate,
  profileAuthorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  getVolunteerProfileController,
);

// ==========================================
// PUBLIC APPLICATION SUBMISSION
// ==========================================

router.post(
  "/applications",
  publicVolunteerApplicationLimiter,
  validate(createApplicationSchema),
  submitPublicApplication,
);

// ==========================================
// STAFF-ASSISTED APPLICATION SUBMISSION
// ==========================================

router.post(
  "/applications/staff-assisted",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_CREATE, hasPermission),
  validate(createApplicationSchema),
  submitStaffApplication,
);

// ==========================================
// GET ALL APPLICATIONS
// ==========================================

router.get(
  "/applications",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  getApplications,
);

// ==========================================
// GET APPLICATION BY ID
// ==========================================

router.get(
  "/applications/:id",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  getApplication,
);

export default router;
