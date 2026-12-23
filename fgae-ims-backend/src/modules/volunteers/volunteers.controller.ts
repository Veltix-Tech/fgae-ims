import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";

import {
  AppError,
  submitApplication,
  getAllApplications,
  getApplicationById,
  canAccessBranch,
  getActiveDepartments,
  getVolunteerProjectOptions,
} from "./volunteers.service.js";

import type { CreateApplicationInput } from "./volunteers.schema.js";

export const getDepartments = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const departments = await getActiveDepartments();

    res.status(200).json({
      success: true,
      message: "Departments retrieved successfully",
      data: departments,
      metadata: {
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    handleError(error, res);
  }
};

export const getProjectOptions = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const projects = await getVolunteerProjectOptions();
    res.status(200).json({
      success: true,
      message: "Volunteer project options retrieved successfully",
      data: projects,
      metadata: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    handleError(error, res);
  }
};

// ==========================================
// SUBMIT PUBLIC APPLICATION
// ==========================================

export const submitPublicApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const result = await submitApplication(req.body as CreateApplicationInput, {
      channel: "PUBLIC",
    });

    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      success: true,
      message: "Volunteer application submitted successfully",
      data: result.application,
      paymentAccess: {
        token: result.paymentAccessToken,
        expiresAt: result.paymentAccessTokenExpiresAt,
      },
      metadata: {
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    handleError(error, res);
  }
};

// ==========================================
// SUBMIT STAFF-ASSISTED APPLICATION
// ==========================================

export const submitStaffApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const data = req.body as CreateApplicationInput;

    // A staff member may submit only for a branch
    // within their organizational scope.
    const hasBranchAccess = await canAccessBranch(
      userId,
      data.preferredBranchId,
    );

    if (!hasBranchAccess) {
      res.status(403).json({
        success: false,
        message: "You cannot submit applications for this branch",
      });
      return;
    }

    const result = await submitApplication(data, {
      channel: "STAFF_ASSISTED",
      submittedByUserId: userId,
    });

    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      success: true,
      message: "Volunteer application submitted successfully",
      data: result.application,
      paymentAccess: {
        token: result.paymentAccessToken,
        expiresAt: result.paymentAccessTokenExpiresAt,
      },
      metadata: {
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    handleError(error, res);
  }
};

// ==========================================
// GET ALL APPLICATIONS
// ==========================================

export const getApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100
    ) {
      res.status(400).json({
        success: false,
        message: "Page must be positive and limit must be between 1 and 100",
      });
      return;
    }

    const allowedStatuses = [
      "AWAITING_PAYMENT",
      "REGISTERED",
      "CANCELLED",
    ] as const;

    const statusValue = req.query.status;

    if (
      statusValue !== undefined &&
      (typeof statusValue !== "string" ||
        !allowedStatuses.includes(
          statusValue as (typeof allowedStatuses)[number],
        ))
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid application status",
      });
      return;
    }

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : undefined;

    const result = await getAllApplications(userId, {
      page,
      limit,
      ...(typeof statusValue === "string"
        ? {
            status: statusValue as
              "AWAITING_PAYMENT" | "REGISTERED" | "CANCELLED",
          }
        : {}),
      ...(search ? { search } : {}),
    });

    res.status(200).json({
      success: true,
      message: "Applications retrieved successfully",
      data: result.applications,
      metadata: {
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
          hasNextPage: result.page < result.totalPages,
          hasPreviousPage: result.page > 1,
        },
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    handleError(error, res);
  }
};

// ==========================================
// GET APPLICATION BY ID
// ==========================================

export const getApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const applicationId = req.params.id;
    if (typeof applicationId !== "string") {
      throw new AppError(400, "Invalid application ID");
    }

    const application = await getApplicationById(userId, applicationId);

    res.status(200).json({
      success: true,
      message: "Application retrieved successfully",
      data: application,
      metadata: {
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    handleError(error, res);
  }
};

// ==========================================
// CENTRAL ERROR HANDLER
// ==========================================

const handleError = (error: unknown, res: Response): void => {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A record with this information already exists",
      });
      return;
    }

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "Requested record was not found",
      });
      return;
    }

    if (error.code === "P2034") {
      res.status(409).json({
        success: false,
        message: "A concurrent database update occurred. Please retry",
      });
      return;
    }
  }

  // Log the complete error internally, but do not expose
  // database details or personal information to API clients.
  console.error("Volunteer application error:", error);

  res.status(500).json({
    success: false,
    message: "An unexpected error occurred",
  });
};
