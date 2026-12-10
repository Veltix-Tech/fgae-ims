import type { RequestHandler } from "express";

import { AppError } from "../../utils/AppError.js";
import type { PaymentService } from "./payment.service.js";
import { paymentListQuerySchema } from "./payment.validation.js";

export const createPaymentController = (service: PaymentService) => {
  const getActorId = (req: Parameters<RequestHandler>[0]) => {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    return userId;
  };

  const listPayments: RequestHandler = async (req, res, next) => {
    try {
      const parsed = paymentListQuerySchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          status: "error",
          message: "Invalid payment filters",
          errors: parsed.error.issues,
        });
      }

      const result = await service.listPayments(getActorId(req), parsed.data);

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const getPayment: RequestHandler = async (req, res, next) => {
    try {
      const id = req.params.id;

      if (typeof id !== "string" || !id.trim()) {
        throw new AppError("Valid payment ID is required", 400);
      }

      const result = await service.getPayment(getActorId(req), id);

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const getPaymentDashboard: RequestHandler = async (req, res, next) => {
    try {
      const result = await service.getPaymentDashboard(getActorId(req));

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  return {
    listPayments,
    getPayment,
    getPaymentDashboard,
  };
};
