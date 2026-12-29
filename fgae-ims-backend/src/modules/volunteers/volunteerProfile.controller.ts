import type { NextFunction, Request, Response } from "express";

import { AppError } from "../../utils/AppError.js";
import {
  getVolunteerProfile,
  listVolunteerProfiles,
} from "./services/volunteer-profile.service.js";

const actorId = (req: Request): string => {
  if (!req.auth?.userId) throw new AppError("Authentication required", 401);
  return req.auth.userId;
};

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const list = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 25);
    if (
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100
    ) {
      throw new AppError(
        "Page must be positive and limit must be between 1 and 100",
        400,
      );
    }
    const search = optionalString(req.query.search);
    const departmentId = optionalString(req.query.departmentId);
    const projectId = optionalString(req.query.projectId);
    const result = await listVolunteerProfiles(actorId(req), {
      page,
      limit,
      unassignedOnly: req.query.unassignedOnly === "true",
      ...(search ? { search } : {}),
      ...(departmentId ? { departmentId } : {}),
      ...(projectId ? { projectId } : {}),
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listVolunteerProfilesController = list;

export const getVolunteerProfileController = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (typeof req.params.id !== "string")
      throw new AppError("Invalid volunteer ID", 400);
    res.json({
      success: true,
      data: await getVolunteerProfile(actorId(req), req.params.id),
    });
  } catch (error) {
    next(error);
  }
};
