import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";

import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

import { createFinanceController } from "./finance.controller.js";
import { createFinanceService } from "./finance.service.js";
import { createPaymentController } from "./payment.controller.js";
import { createPaymentService } from "./payment.service.js";

type FinanceService = ReturnType<typeof createFinanceService>;

export const createFinanceRouter = (
  service: FinanceService,
  paymentService = createPaymentService(),
) => {
  const router = Router();
  const controller = createFinanceController(service);
  const paymentController = createPaymentController(paymentService);

  router.use(authenticate);

  // Registration payment monitoring
  router.get(
    "/payments",
    authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
    paymentController.listPayments,
  );

  router.get(
    "/payments/dashboard",
    authorize(PERMISSIONS.FINANCE_REPORT_VIEW, permissionChecker),
    paymentController.getPaymentDashboard,
  );

  router.get(
    "/payments/:id",
    authorize(PERMISSIONS.FINANCE_TRANSACTION_VIEW, permissionChecker),
    paymentController.getPayment,
  );

  // Allowance workflow
  router.post(
    "/allowances",
    authorize(PERMISSIONS.VOLUNTEER_ALLOWANCE_REQUEST, permissionChecker),
    controller.submitAllowance,
  );

  router.post(
    "/allowances/:id/forward",
    authorize(PERMISSIONS.VOLUNTEER_ALLOWANCE_APPROVE, permissionChecker),
    controller.forwardAllowance,
  );

  router.post(
    "/allowances/:id/supervisor-reject",
    authorize(PERMISSIONS.VOLUNTEER_ALLOWANCE_REJECT, permissionChecker),
    controller.rejectBySupervisor,
  );

  router.get(
    "/allowances/finance-queue",
    authorize(PERMISSIONS.FINANCE_ALLOWANCE_REVIEW, permissionChecker),
    controller.getFinanceQueue,
  );

  router.get(
    "/allowances/dashboard",
    authorize(PERMISSIONS.FINANCE_REPORT_VIEW, permissionChecker),
    controller.getAllowanceDashboard,
  );

  router.post(
    "/allowances/:id/finance-approve",
    authorize(PERMISSIONS.FINANCE_ALLOWANCE_REVIEW, permissionChecker),
    controller.approveByFinance,
  );

  router.post(
    "/allowances/:id/finance-reject",
    authorize(PERMISSIONS.FINANCE_ALLOWANCE_REJECT, permissionChecker),
    controller.rejectByFinance,
  );

  return router;
};
