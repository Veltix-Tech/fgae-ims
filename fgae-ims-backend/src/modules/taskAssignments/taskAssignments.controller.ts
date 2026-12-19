import type { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";

import {
  createTaskAssignmentSchema,
  taskAssignmentIdParamSchema,
  updateTaskAssignmentStatusSchema,
} from "./taskAssignments.schema.js";

import type { TaskAssignmentService } from "./taskAssignments.service.js";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]).optional(),
  taskId: z.string().uuid().optional(),
  volunteerAssignmentId: z.string().uuid().optional(),
});

const getActorId = (req: Request): string => {
  const actorId = req.auth?.userId;

  if (!actorId) {
    throw new AppError("Authentication required", 401);
  }

  return actorId;
};

const parseOrThrow = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw new AppError(
      result.error.issues[0]?.message ?? "Invalid request",
      400,
    );
  }

  return result.data;
};

export const createTaskAssignmentController = (
  service: TaskAssignmentService,
) => ({
  create: async (req: Request, res: Response) => {
    const actorId = getActorId(req);
    const input = parseOrThrow(createTaskAssignmentSchema, req.body);

    const data = await service.create(actorId, input, {
      actorId,
      request: req,
    });

    return res.status(201).json({
      success: true,
      message: "Task assigned successfully",
      data,
      metadata: { timestamp: new Date().toISOString() },
    });
  },

  list: async (req: Request, res: Response) => {
    const actorId = getActorId(req);
    const query = parseOrThrow(listQuerySchema, req.query);

    const data = await service.list(actorId, {
      page: query.page,
      limit: query.limit,
      ...(query.status !== undefined ? { status: query.status } : {}),
      ...(query.taskId !== undefined ? { taskId: query.taskId } : {}),
      ...(query.volunteerAssignmentId !== undefined
        ? { volunteerAssignmentId: query.volunteerAssignmentId }
        : {}),
    });

    return res.status(200).json({
      success: true,
      message: "Task assignments retrieved successfully",
      data,
      metadata: { timestamp: new Date().toISOString() },
    });
  },

  getById: async (req: Request, res: Response) => {
    const actorId = getActorId(req);
    const { id } = parseOrThrow(taskAssignmentIdParamSchema, req.params);

    const data = await service.getById(actorId, id);

    return res.status(200).json({
      success: true,
      message: "Task assignment retrieved successfully",
      data,
      metadata: { timestamp: new Date().toISOString() },
    });
  },

  updateStatus: async (req: Request, res: Response) => {
    const actorId = getActorId(req);
    const { id } = parseOrThrow(taskAssignmentIdParamSchema, req.params);
    const input = parseOrThrow(updateTaskAssignmentStatusSchema, req.body);

    const data = await service.updateStatus(actorId, id, input, {
      actorId,
      request: req,
    });

    return res.status(200).json({
      success: true,
      message: "Task status updated successfully",
      data,
      metadata: { timestamp: new Date().toISOString() },
    });
  },
});
