import { Router } from "express";
import { validate, validateQuery } from "../../middleware/validate.js";
import {
  createPaymentRequest,
  getPaymentById,
  getPaymentStatus,
  telebirrCallback,
  verifyPayment,
  getMyPaymentHistoryController,
} from "./volunteerPayments.controller.js";
import {
  applicationIdParamsSchema,
  createPaymentRequestSchema,
  paymentIdParamsSchema,
  paymentReferenceParamsSchema,
  myPaymentHistoryQuerySchema,
} from "./volunteerPayments.schema.js";
import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../../utils/AppError.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { hasPermission } from "../volunteers/volunteers.permissions.js";
import {
  paymentReconciliationLimiter,
  telebirrCallbackLimiter,
} from "../../config/rateLimit.js";

const router = Router();

const validateParams =
  (schema: ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(new AppError("Invalid payment request parameters", 400));
      return;
    }
    next();
  };

router.post(
  "/volunteer-applications/:applicationId/payments",
  validateParams(applicationIdParamsSchema),
  validate(createPaymentRequestSchema),
  createPaymentRequest,
);

router.post(
  "/volunteers/applications/:applicationId/payment-request",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_CREATE, hasPermission),
  validateParams(applicationIdParamsSchema),
  validate(createPaymentRequestSchema),
  createPaymentRequest,
);

router.get(
  "/volunteer-applications/:applicationId/payments/:paymentReference",
  validateParams(paymentReferenceParamsSchema),
  getPaymentStatus,
);

router.get(
  "/volunteer-payments/my-history",
  authenticate,
  validateQuery(myPaymentHistoryQuerySchema),
  getMyPaymentHistoryController,
);

router.post(
  "/volunteer-applications/:applicationId/payments/:paymentReference/verify",
  paymentReconciliationLimiter,
  validateParams(paymentReferenceParamsSchema),
  verifyPayment,
);

router.get(
  "/payments/:paymentId",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_READ, hasPermission),
  paymentReconciliationLimiter,
  validateParams(paymentIdParamsSchema),
  getPaymentById,
);

router.post(
  "/payments/telebirr/callback",
  telebirrCallbackLimiter,
  telebirrCallback,
);

export default router;
