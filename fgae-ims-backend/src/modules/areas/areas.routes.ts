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
  createAreaSchema,
  updateAreaSchema,
  areaIdSchema,
} from "./areas.schema.js";

import {
  createAreaController,
  getAllAreasController,
  getAreaByIdController,
  updateAreaController,
  deleteAreaController,
} from "./areas.controller.js";

const router = Router();

const checkPermission = createPermissionChecker();
const checkScope = createScopeChecker();

// SUPER ADMIN ONLY
const requireSuperAdmin: RequestHandler = async (req, _res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return next(new AppError("Authentication required", 401));
    }

    const context = await loadAccessContext(userId);

    if (!context || context.role !== ROLES.SUPER_ADMIN) {
      return next(new AppError("Super Admin access required", 403));
    }

    next();
  } catch (error) {
    next(error);
  }
};

// VALIDATE URL PARAMETERS
const validateParams = (schema: ZodType): RequestHandler => {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params);

    if (!result.success) {
      return next(new AppError("Invalid URL parameters", 400));
    }

    next();
  };
};

// CREATE AREA: SUPER ADMIN ONLY
router.post(
  "/",
  authenticate,
  requireSuperAdmin,
  validate(createAreaSchema),
  createAreaController,
);

// LIST AREAS
router.get(
  "/",
  authenticate,
  authorize(PERMISSIONS.AREA_READ, checkPermission),
  getAllAreasController,
);

// GET AREA BY ID
router.get(
  "/:id",
  authenticate,
  authorize(PERMISSIONS.AREA_READ, checkPermission),
  validateParams(areaIdSchema),
  authorizeScope(
    "AREA",
    (req: Request) =>
      typeof req.params.id === "string"
        ? req.params.id
        : undefined,
    checkScope,
  ),
  getAreaByIdController,
);

// UPDATE ASSIGNED AREA
router.patch(
  "/:id",
  authenticate,
  authorize(PERMISSIONS.AREA_MANAGE, checkPermission),
  validateParams(areaIdSchema),
  authorizeScope(
    "AREA",
    (req: Request) =>
      typeof req.params.id === "string"
        ? req.params.id
        : undefined,
    checkScope,
  ),
  validate(updateAreaSchema),
  updateAreaController,
);

// DELETE AREA: SUPER ADMIN ONLY
router.delete(
  "/:id",
  authenticate,
  requireSuperAdmin,
  validateParams(areaIdSchema),
  deleteAreaController,
);

export default router;
