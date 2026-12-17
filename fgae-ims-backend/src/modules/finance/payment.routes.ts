import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { createPaymentController } from "./payment.controller.js";
import { createPaymentService } from "./payment.service.js";

type PaymentService = ReturnType<typeof createPaymentService>;

export const createPaymentRouter = (
  service: PaymentService = createPaymentService(),
) => {
  const router = Router();
  const controller = createPaymentController(service);

  router.use(authenticate);

  router.get(
    "/",
    authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
    controller.listPayments,
  );

  router.get(
    "/dashboard",
    authorize(PERMISSIONS.FINANCE_REPORT_VIEW, permissionChecker),
    controller.getPaymentDashboard,
  );

  router.get(
    "/:id",
    authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
    controller.getPayment,
  );

  return router;
};

export const paymentRoutes = createPaymentRouter();
