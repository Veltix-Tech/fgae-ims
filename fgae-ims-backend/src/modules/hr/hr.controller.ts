
import type { RequestHandler } from "express";

import {
  getHrDashboard,
  getHrStaff,
  getHrVolunteers,
  getHrApplications,
  getHrProjects,
  getHrFinanceOverview,
  getHrAuditLogs,
} from "./hr.service.js";

import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../../utils/AppError.js";

export const getDashboard: RequestHandler = async (
  req,
  res,
  next,
) => {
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

export const getStaff: RequestHandler = async (
  req,
  res,
  next,
) => {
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

export const getVolunteers: RequestHandler = async (
  req,
  res,
  next,
) => {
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

export const getApplications: RequestHandler = async (
  req,
  res,
  next,
) => {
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

export const getProjects: RequestHandler = async (
  req,
  res,
  next,
) => {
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

    const page = req.query.page
      ? Number(req.query.page)
      : undefined;

    const limit = req.query.limit
      ? Number(req.query.limit)
      : undefined;

    const search =
      typeof req.query.search === "string"
        ? req.query.search
        : undefined;

    const result = await getHrAuditLogs(
      userId,
      page,
      limit,
      search,
    );

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
