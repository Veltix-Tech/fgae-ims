import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../utils/AppError.js";
import {
  createRegistrationPaymentRequest,
  getPaymentStatusById,
  getRegistrationPaymentStatus,
  getMyPaymentHistory,
  processVerifiedProviderCallback,
  verifyRegistrationPayment,
} from "./volunteerPayments.service.js";

const getPaymentToken = (req: Request): string => {
  const token = req.header("x-application-payment-token")?.trim();
  if (!token || token.length > 200) {
    throw new AppError("Application payment token is required", 401);
  }
  return token;
};

const getRouteParam = (req: Request, name: string): string => {
  const value = req.params[name];
  if (typeof value !== "string") {
    throw new AppError("Invalid payment request parameters", 400);
  }
  return value;
};

export const createPaymentRequest = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await createRegistrationPaymentRequest(
      getRouteParam(req, "applicationId"),
      getPaymentToken(req),
      req.body,
    );

    res.status(201).json({
      success: true,
      message: "Registration payment request created",
      data: {
        ...result.payment,
        checkoutUrl: result.checkoutUrl,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getPaymentStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const payment = await getRegistrationPaymentStatus(
      getRouteParam(req, "applicationId"),
      getRouteParam(req, "paymentReference"),
      getPaymentToken(req),
    );

    res.status(200).json({
      success: true,
      message: "Payment status retrieved",
      data: payment,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPaymentHistoryController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;
    if (!userId) throw new AppError("Authentication required", 401);
    const result = await getMyPaymentHistory(userId, req.query as never);
    res.status(200).json({
      success: true,
      message: "Volunteer payment history retrieved",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const verifyPayment = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const payment = await verifyRegistrationPayment(
      getRouteParam(req, "applicationId"),
      getRouteParam(req, "paymentReference"),
      getPaymentToken(req),
    );

    res.status(200).json({
      success: true,
      message: "Payment verification completed",
      data: payment,
    });
  } catch (error) {
    next(error);
  }
};

export const getPaymentById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;
    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const payment = await getPaymentStatusById(
      getRouteParam(req, "paymentId"),
      userId,
    );
    res.status(200).json({
      success: true,
      message: "Payment status retrieved",
      data: payment,
    });
  } catch (error) {
    next(error);
  }
};

export const telebirrCallback = async (
  req: Request & { rawBody?: Buffer },
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.rawBody) {
      throw new AppError("Payment callback body is unavailable", 400);
    }

    await processVerifiedProviderCallback({
      rawBody: req.rawBody,
      headers: req.headers,
    });
    res.status(200).json({
      success: true,
      message: "Payment callback processed",
    });
  } catch (error) {
    next(error);
  }
};
