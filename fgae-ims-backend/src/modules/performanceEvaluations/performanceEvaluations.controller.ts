import type { Request, Response, NextFunction, RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";
import {
  createEvaluationSchema,
  evaluationIdParamSchema,
  listEvaluationsQuerySchema,
  reviewEvaluationSchema,
  taskAssignmentEvaluationParamSchema,
} from "./performanceEvaluations.schema.js";
import {
  getPerformanceEvaluation,
  getVolunteerPerformanceSummary,
  listMyConfirmedEvaluations,
  listPerformanceEvaluations,
  reviewPerformanceEvaluation,
  submitPerformanceEvaluation,
} from "./performanceEvaluations.service.js";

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

const asyncHandler = (
  action: (req: Request, res: Response) => Promise<unknown>,
): RequestHandler => (req, res, next: NextFunction) => {
  void action(req, res).catch(next);
};

const send = (res: Response, message: string, data: unknown, status = 200) =>
  res.status(status).json({
    success: true,
    message,
    data,
    metadata: { timestamp: new Date().toISOString() },
  });

export const performanceEvaluationsController = {
  submit: asyncHandler(async (req, res) => {
    const { taskAssignmentId } = parse(
      taskAssignmentEvaluationParamSchema,
      req.params,
    );
    const data = await submitPerformanceEvaluation(
      actorId(req),
      taskAssignmentId,
      parse(createEvaluationSchema, req.body),
      req,
    );
    return send(
      res,
      "Performance evaluation submitted for confirmation",
      data,
      201,
    );
  }),

  review: asyncHandler(async (req, res) => {
    const { evaluationId } = parse(evaluationIdParamSchema, req.params);
    const data = await reviewPerformanceEvaluation(
      actorId(req),
      evaluationId,
      parse(reviewEvaluationSchema, req.body),
      req,
    );
    return send(res, "Performance evaluation review recorded", data);
  }),

  get: asyncHandler(async (req, res) => {
    const { evaluationId } = parse(evaluationIdParamSchema, req.params);
    return send(
      res,
      "Performance evaluation retrieved successfully",
      await getPerformanceEvaluation(actorId(req), evaluationId),
    );
  }),

  list: asyncHandler(async (req, res) =>
    send(
      res,
      "Performance evaluations retrieved successfully",
      await listPerformanceEvaluations(
        actorId(req),
        parse(listEvaluationsQuerySchema, req.query),
      ),
    ),
  ),

  listMine: asyncHandler(async (req, res) =>
    send(
      res,
      "Confirmed evaluations retrieved successfully",
      await listMyConfirmedEvaluations(actorId(req)),
    ),
  ),

  summary: asyncHandler(async (req, res) => {
    const volunteerId = req.params.volunteerId;
    if (typeof volunteerId !== "string") {
      throw new AppError("Invalid volunteer ID", 400);
    }
    return send(
      res,
      "Volunteer performance summary retrieved successfully",
      await getVolunteerPerformanceSummary(actorId(req), volunteerId),
    );
  }),
};
