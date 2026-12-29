import { Router } from "express";

import { validate } from "../../middleware/validate.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";

import { permissionChecker } from "./accessService.js";
import { PERMISSIONS } from "./permissions.js";
import { adminPasswordResetSchema } from "./adminPasswordReset.validation.js";

import { requireTrustedOrigin } from "../../middleware/requireTrustedOrigin.js";

import {
  loginSchema,
  createStaffSchema,
  assignStaffRoleSchema,
} from "./auth.validation.js";

import {
  login,
  refresh,
  logout,
  logoutAll,
  createStaff,
  assignStaffRole,
  getMe,
  resetUserPassword,
} from "./auth.controller.js";

import {
  requestPasswordReset,
  confirmPasswordReset,
} from "./passwordReset.controller.js";

import {
  requestPasswordResetSchema,
  confirmPasswordResetSchema,
} from "./passwordReset.validation.js";

import { changePassword } from "./changePassword.controller.js";

import { changePasswordSchema } from "./changePassword.validation.js";

import {
  loginLimiter,
  refreshLimiter,
  logoutLimiter,
  logoutAllLimiter,
  passwordResetRequestLimiter,
  passwordResetConfirmLimiter,
} from "../../config/rateLimit.js";

const router = Router();

// Public authentication routes.
router.post(
  "/login",
  loginLimiter,
  requireTrustedOrigin,
  validate(loginSchema),
  login,
);

router.post("/refresh", refreshLimiter, requireTrustedOrigin, refresh);

router.post("/logout", logoutLimiter, requireTrustedOrigin, logout);

// Protected current-user endpoint.
router.get("/me", authenticate, getMe);

router.post("/logout-all", logoutAllLimiter, authenticate, logoutAll);

router.post(
  "/forgot-password",
  passwordResetRequestLimiter,
  validate(requestPasswordResetSchema),
  requestPasswordReset,
);

router.post(
  "/reset-password",
  passwordResetConfirmLimiter,
  validate(confirmPasswordResetSchema),
  confirmPasswordReset,
);

router.post(
  "/change-password",
  authenticate,
  validate(changePasswordSchema),
  changePassword,
);

// Protected staff account creation.
router.post(
  "/staff",
  authenticate,
  authorize(PERMISSIONS.USER_CREATE, permissionChecker),
  validate(createStaffSchema),
  createStaff,
);

router.post(
  "/staff/reset-password",
  authenticate,
  authorize(PERMISSIONS.USER_PASSWORD_RESET, permissionChecker),
  validate(adminPasswordResetSchema),
  resetUserPassword,
);
// Protected staff role reassignment.
router.patch(
  "/staff/role",
  authenticate,
  authorize(PERMISSIONS.ROLE_ASSIGN, permissionChecker),
  validate(assignStaffRoleSchema),
  assignStaffRole,
);

export default router;
