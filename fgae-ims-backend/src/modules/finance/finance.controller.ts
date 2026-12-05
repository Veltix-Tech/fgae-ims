
import type { RequestHandler } from "express";

import { AppError } from "../../utils/AppError.js";
import { createFinanceService } from "./finance.service.js";
import {
  createAllowanceSchema,
  rejectAllowanceSchema,
} from "./finance.validation.js";

type FinanceService = ReturnType<typeof createFinanceService>;

export const createFinanceController = (
  service: FinanceService,
) => {
  const getActorId = (req: Parameters<RequestHandler>[0]) => {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    return userId;
  };

  const getAllowanceId = (req: Parameters<RequestHandler>[0]) => {
    const id = req.params.id;

    if (typeof id !== "string" || !id.trim()) {
      throw new AppError("Valid allowance ID is required", 400);
    }

    return id;
  };

  const submitAllowance: RequestHandler = async (req, res, next) => {
    try {
      const actorId = getActorId(req);
      const parsed = createAllowanceSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          status: "error",
          message: "Invalid allowance request",
          errors: parsed.error.issues,
        });
      }

      const result = await service.submitAllowance(
        actorId,
        parsed.data,
      );

      return res.status(201).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const getFinanceQueue: RequestHandler = async (req, res, next) => {
    try {
      const result = await service.getFinanceQueue(getActorId(req));

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const forwardAllowance: RequestHandler = async (req, res, next) => {
    try {
      const result = await service.forwardAllowanceToFinance(
        getActorId(req),
        getAllowanceId(req),
      );

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const getAllowanceDashboard: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const result = await service.getAllowanceDashboard(getActorId(req));

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

  const rejectBySupervisor: RequestHandler = async (
    req,
    res,
    next,
  ) => {
    try {
      const parsed = rejectAllowanceSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          status: "error",
          message: "A valid rejection reason is required",
          errors: parsed.error.issues,
        });
      }

      const result = await service.rejectBySupervisor(
        getActorId(req),
        getAllowanceId(req),
        parsed.data.reason,
      );

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const rejectByFinance: RequestHandler = async (req, res, next) => {
    try {
      const parsed = rejectAllowanceSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          status: "error",
          message: "A valid rejection reason is required",
          errors: parsed.error.issues,
        });
      }

      const result = await service.rejectByFinance(
        getActorId(req),
        getAllowanceId(req),
        parsed.data.reason,
      );

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const disburseAllowance: RequestHandler = async (
    req,
    res,
    next,
  ) => {
    try {
      const result = await service.initiateAllowanceTransfer(
        getActorId(req),
        getAllowanceId(req),
      );

      return res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  const reconcileAllowanceTransfer: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const result = await service.reconcileAllowanceTransfer(
      getActorId(req),
      getAllowanceId(req),
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

  return {
    submitAllowance,
    getFinanceQueue,
    forwardAllowance,
    rejectBySupervisor,
    rejectByFinance,
    disburseAllowance,
    getAllowanceDashboard,
    reconcileAllowanceTransfer,
  };
};
