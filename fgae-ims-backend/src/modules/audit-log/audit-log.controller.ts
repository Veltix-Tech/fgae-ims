import type { Request, Response } from "express";
import { AppError } from "../../utils/AppError.js";
import {
  auditLogIdParamSchema,
  auditLogListQuerySchema,
} from "./audit-log.validation.js";
import { getAuditLogById, getAuditLogs } from "./audit-log.service.js";

const getActorId = (req: Request): string => {
  const actorId = req.auth?.userId;
  if (!actorId) throw new AppError("Authentication required", 401);
  return actorId;
};

export const listAuditLogs = async (req: Request, res: Response) => {
  const queryResult = auditLogListQuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    throw new AppError(
      queryResult.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }

  const result = await getAuditLogs(getActorId(req), queryResult.data);
  res.status(200).json({
    success: true,
    message: "Audit logs retrieved successfully",
    data: result.logs,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const getAuditLog = async (req: Request, res: Response) => {
  const paramsResult = auditLogIdParamSchema.safeParse(req.params);
  if (!paramsResult.success) {
    throw new AppError(
      paramsResult.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }

  const log = await getAuditLogById(getActorId(req), paramsResult.data.id);
  res.status(200).json({
    success: true,
    message: "Audit log retrieved successfully",
    data: log,
    metadata: { timestamp: new Date().toISOString() },
  });
};
