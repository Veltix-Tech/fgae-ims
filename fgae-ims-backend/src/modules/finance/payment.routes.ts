import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { createPaymentController } from "./payment.controller.js";
import { createPaymentService } from "./payment.service.js";

export const paymentRoutes = Router();
const controller = createPaymentController(createPaymentService());

paymentRoutes.use(authenticate);

paymentRoutes.get(
  "/",
  authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
  controller.listPayments,
);

paymentRoutes.get(
  "/dashboard",
  authorize(PERMISSIONS.FINANCE_REPORT_VIEW, permissionChecker),
  controller.getPaymentDashboard,
);

paymentRoutes.get(
  "/:id",
  authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
  controller.getPayment,
);
