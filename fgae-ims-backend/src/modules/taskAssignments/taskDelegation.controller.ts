import type { Request, Response, NextFunction, RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";
import {
  assignTaskSupervisorSchema,
  taskIdParamSchema,
} from "./taskDelegation.schema.js";
import {
  assignTaskSupervisor,
  listEligibleVolunteersForTask,
  listMySupervisedTasks,
  listTaskSupervisorAssignments,
} from "./taskDelegation.service.js";

const actorId = (req: Request): string => {
  if (!req.auth?.userId) throw new AppError("Authentication required", 401);
  return req.auth.userId;
};

const parse = <T>(schema: import("zod").ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      result.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }
  return result.data;
};

const send = (res: Response, message: string, data: unknown, status = 200) =>
  res.status(status).json({
    success: true,
    message,
    data,
    metadata: { timestamp: new Date().toISOString() },
  });

const asyncHandler = (
  action: (req: Request, res: Response) => Promise<unknown>,
): RequestHandler => (req, res, next: NextFunction) => {
  void action(req, res).catch(next);
};

export const taskDelegationController = {
  assignSupervisor: asyncHandler(async (req, res) => {
    const { taskId } = parse(taskIdParamSchema, req.params);
    const data = await assignTaskSupervisor(
      actorId(req),
      taskId,
      parse(assignTaskSupervisorSchema, req.body),
      req,
    );
    return send(res, "Task supervisor assigned successfully", data, 201);
  }),

  listSupervisors: asyncHandler(async (req, res) => {
    const { taskId } = parse(taskIdParamSchema, req.params);
    return send(
      res,
      "Task supervisor assignment history retrieved successfully",
      await listTaskSupervisorAssignments(actorId(req), taskId),
    );
  }),

  listMyTasks: asyncHandler(async (req, res) =>
    send(
      res,
      "Supervised tasks retrieved successfully",
      await listMySupervisedTasks(actorId(req)),
    ),
  ),

  listEligibleVolunteers: asyncHandler(async (req, res) => {
    const { taskId } = parse(taskIdParamSchema, req.params);
    return send(
      res,
      "Eligible volunteers retrieved successfully",
      await listEligibleVolunteersForTask(actorId(req), taskId),
    );
  }),
};
