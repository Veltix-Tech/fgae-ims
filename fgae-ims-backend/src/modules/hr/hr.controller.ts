import type { RequestHandler } from "express";

import {
  getHrDashboard,
  getHrStaff,
  getHrStaffMember,
  getHrVolunteers,
  getHrApplications,
  getHrProjects,
  getHrFinanceOverview,
  getHrAuditLogs,
} from "./hr.service.js";
import { createStaffAccount } from "../auth/accountManagement.service.js";
import {
  previewStaffImport,
  confirmStaffImport,
  exportHrRecords,
  generateStaffImportTemplate,
} from "./hr.excel.service.js";

import type { Request, Response, NextFunction } from "express";

import { AppError } from "../../utils/AppError.js";

export const getDashboard: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const dashboard = await getHrDashboard(userId);

    return res.status(200).json({
      status: "success",
      data: dashboard,
    });
  } catch (error) {
    next(error);
  }
};

export const getStaff: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const result = await getHrStaff(
      userId,
      req.query.page,
      req.query.limit,
      req.query.search,
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getStaffMember: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) throw new AppError("Authentication required", 401);
    const staffId =
      typeof req.params.id === "string" ? req.params.id : undefined;
    if (!staffId) throw new AppError("Staff member ID is required", 400);
    const result = await getHrStaffMember(userId, staffId);
    return res.status(200).json({ status: "success", data: result });
  } catch (error) {
    next(error);
  }
};

export const getVolunteers: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const result = await getHrVolunteers(
      userId,
      req.query.page,
      req.query.limit,
      req.query.search,
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getApplications: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const result = await getHrApplications(
      userId,
      req.query.page,
      req.query.limit,
      req.query.search,
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getProjects: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const result = await getHrProjects(
      userId,
      req.query.page,
      req.query.limit,
      req.query.search,
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export async function getFinanceOverview(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const result = await getHrFinanceOverview(userId);

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const page = req.query.page ? Number(req.query.page) : undefined;

    const limit = req.query.limit ? Number(req.query.limit) : undefined;

    const search =
      typeof req.query.search === "string" ? req.query.search : undefined;

    const result = await getHrAuditLogs(userId, page, limit, search);

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export const createStaff: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const input = req.body;

    const result = await createStaffAccount({
      actorId: userId,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      roleCode: input.roleCode,
      organizationId: input.organizationId,
      ...(input.phone ? { phone: input.phone } : {}),
      ...(input.middleName ? { middleName: input.middleName } : {}),
      ...(input.areaId ? { areaId: input.areaId } : {}),
      ...(input.branchId ? { branchId: input.branchId } : {}),
      metadata: {
        ...(req.ip ? { ipAddress: req.ip } : {}),
        ...(req.get("user-agent") ? { userAgent: req.get("user-agent")! } : {}),
      },
    });

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    return res.status(201).json({
      status: "success",
      message: "Staff account created successfully",
      data: {
        staff: {
          id: result.user.id,
          firstName: result.user.firstName,
          middleName: result.user.middleName,
          lastName: result.user.lastName,
          email: result.user.email,
          phone: result.user.phone,
          status: result.user.status,
          createdAt: result.user.createdAt,
        },
        role: result.role,
        organizationId: result.organizationId,
        areaId: result.areaId,
        branchId: result.branchId,
        initialPassword: result.initialPassword,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const previewStaffExcel: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AppError("Authentication required", 401);
    }

    if (!req.file) {
      throw new AppError("Upload an .xlsx file using the file field", 400);
    }

    const result = await previewStaffImport(req.file.buffer);

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const confirmStaffExcel: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AppError("Authentication required", 401);
    }

    const result = await confirmStaffImport(req.auth.userId, req.body?.rows, {
      ...(req.ip ? { ipAddress: req.ip } : {}),
      ...(req.get("user-agent") ? { userAgent: req.get("user-agent")! } : {}),
    });

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const exportRecords: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const type = req.params.type;

    if (type !== "staff" && type !== "volunteers") {
      throw new AppError("Invalid export type", 400);
    }

    const ids = Array.isArray(req.query.ids)
      ? req.query.ids.filter((id): id is string => typeof id === "string")
      : typeof req.query.ids === "string"
        ? req.query.ids.split(",").filter(Boolean)
        : undefined;

    const buffer = await exportHrRecords(userId, type, ids);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=${type}-export.xlsx`,
    );

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    return res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};

export const downloadStaffImportTemplate: RequestHandler = async (
  _req,
  res,
  next,
) => {
  try {
    const buffer = await generateStaffImportTemplate();

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="staff-import-template.xlsx"',
    );
    res.setHeader("Cache-Control", "no-store");

    return res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};
