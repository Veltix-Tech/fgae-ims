import { Router, type Request, type RequestHandler } from "express";
import type { ZodType } from "zod";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { authorizeScope } from "../../middleware/authorizeScope.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";

import { PERMISSIONS } from "../auth/permissions.js";
import { ROLES } from "../auth/rolePermissions.js";
import {
  createPermissionChecker,
  createScopeChecker,
  loadAccessContext,
} from "../auth/accessService.js";

import {
  createOrganizationSchema,
  updateOrganizationSchema,
  createBranchSchema,
  updateBranchSchema,
  organizationIdSchema,
  branchIdSchema,
} from "./branches.schema.js";

import {
  createOrganizationController,
  getAllOrganizationsController,
  getOrganizationByIdController,
  updateOrganizationController,
  deleteOrganizationController,
  createBranchController,
  getAllBranchesController,
  getPublicBranchOptionsController,
  getBranchByIdController,
  updateBranchController,
  deleteBranchController,
} from "./branches.controller.js";

const router = Router();

const checkPermission = createPermissionChecker();
const checkScope = createScopeChecker();

/**
 * Restricts access to active Super Admin users.
 */
const requireSuperAdmin: RequestHandler = async (req, _res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return next(new AppError("Authentication required", 401));
    }

    const context = await loadAccessContext(userId);

    if (!context || context.role !== ROLES.SUPER_ADMIN) {
      return next(
        new AppError("Super Admin access required", 403)
      );
    }

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Validates URL parameters.
 */
const validateParams = (schema: ZodType): RequestHandler => {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params);

    if (!result.success) {
      return next(
        new AppError("Invalid URL parameters", 400)
      );
    }

    next();
  };
};

// ORGANIZATION ROUTES
// All organization operations are Super Admin only.

router.post(
  "/organizations",
  authenticate,
  requireSuperAdmin,
  validate(createOrganizationSchema),
  createOrganizationController
);

router.get(
  "/organizations",
  authenticate,
  requireSuperAdmin,
  getAllOrganizationsController
);

router.get(
  "/organizations/:id",
  authenticate,
  requireSuperAdmin,
  validateParams(organizationIdSchema),
  getOrganizationByIdController
);

router.patch(
  "/organizations/:id",
  authenticate,
  requireSuperAdmin,
  validateParams(organizationIdSchema),
  validate(updateOrganizationSchema),
  updateOrganizationController
);

router.delete(
  "/organizations/:id",
  authenticate,
  requireSuperAdmin,
  validateParams(organizationIdSchema),
  deleteOrganizationController
);

// BRANCH ROUTES

// Public registration options. This route intentionally returns only id/name
// for active branches under active areas; protected branch routes are unchanged.
router.get("/branches/options", getPublicBranchOptionsController);

router.post(
  "/branches",
  authenticate,
  authorize(PERMISSIONS.BRANCH_MANAGE, checkPermission),
  validate(createBranchSchema),
  authorizeScope(
    "AREA",
    (req: Request) =>
      typeof req.body.areaId === "string"
        ? req.body.areaId
        : undefined,
    checkScope
  ),
  createBranchController
);

router.get(
  "/branches",
  authenticate,
  authorize(PERMISSIONS.BRANCH_READ, checkPermission),
  getAllBranchesController
);

router.get(
  "/branches/:id",
  authenticate,
  authorize(PERMISSIONS.BRANCH_READ, checkPermission),
  validateParams(branchIdSchema),
  authorizeScope(
    "BRANCH",
    (req: Request) =>
      typeof req.params.id === "string"
        ? req.params.id
        : undefined,
    checkScope
  ),
  getBranchByIdController
);

router.patch(
  "/branches/:id",
  authenticate,
  authorize(PERMISSIONS.BRANCH_MANAGE, checkPermission),
  validateParams(branchIdSchema),
  authorizeScope(
    "BRANCH",
    (req: Request) =>
      typeof req.params.id === "string"
        ? req.params.id
        : undefined,
    checkScope
  ),
  validate(updateBranchSchema),
  updateBranchController
);

router.delete(
  "/branches/:id",
  authenticate,
  authorize(PERMISSIONS.BRANCH_MANAGE, checkPermission),
  validateParams(branchIdSchema),
  authorizeScope(
    "BRANCH",
    (req: Request) =>
      typeof req.params.id === "string"
        ? req.params.id
        : undefined,
    checkScope
  ),
  deleteBranchController
);

export default router;
