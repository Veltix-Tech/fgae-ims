import type { NextFunction, Request, Response } from "express";

import { AppError } from "../../utils/AppError.js";
import {
  getMyAllowanceRequest,
  listMyActiveAssignments,
  listMyAllowanceRequests,
  submitMyAllowanceRequest,
} from "./volunteerAllowance.service.js";
import { volunteerAllowanceSubmissionSchema } from "./volunteerAllowance.schema.js";

const actorId = (req: Request) => {
  if (!req.auth?.userId) throw new AppError("Authentication required", 401);
  return req.auth.userId;
};

export const getMyAllowanceAssignments = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.json({ success: true, data: await listMyActiveAssignments(actorId(req)) });
  } catch (error) {
    next(error);
  }
};

export const submitMyAllowance = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const parsed = volunteerAllowanceSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid allowance request", 400);
    }
    res.status(201).json({
      success: true,
      data: await submitMyAllowanceRequest(actorId(req), parsed.data),
    });
  } catch (error) {
    next(error);
  }
};

export const listMyAllowances = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.json({ success: true, data: await listMyAllowanceRequests(actorId(req)) });
  } catch (error) {
    next(error);
  }
};

export const getMyAllowance = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (typeof req.params.id !== "string" || !req.params.id.trim()) {
      throw new AppError("Valid allowance ID is required", 400);
    }
    res.json({
      success: true,
      data: await getMyAllowanceRequest(actorId(req), req.params.id),
    });
  } catch (error) {
    next(error);
  }
};
