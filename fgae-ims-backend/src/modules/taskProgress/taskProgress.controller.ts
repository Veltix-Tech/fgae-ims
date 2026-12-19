import type { Request, Response, NextFunction, RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";
import {
  createTaskProgressSchema,
  taskEvidenceIdParamSchema,
  reviewTaskProgressSchema,
  taskAssignmentIdParamSchema,
  taskProgressIdParamSchema,
} from "./taskProgress.schema.js";
import {
  downloadTaskEvidence,
  listMyTaskProgress,
  listTaskProgress,
  reviewTaskProgress,
  submitTaskProgress,
  uploadTaskEvidence,
} from "./taskProgress.service.js";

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

export const taskProgressController = {
  submit: asyncHandler(async (req, res) => {
    const { taskAssignmentId } = parse(
      taskAssignmentIdParamSchema,
      req.params,
    );
    const actor = actorId(req);
    const data = await submitTaskProgress(
      actor,
      taskAssignmentId,
      parse(createTaskProgressSchema, req.body),
      req,
    );
    return send(res, "Task progress submitted successfully", data, 201);
  }),

  list: asyncHandler(async (req, res) => {
    const { taskAssignmentId } = parse(
      taskAssignmentIdParamSchema,
      req.params,
    );
    return send(
      res,
      "Task progress history retrieved successfully",
      await listTaskProgress(actorId(req), taskAssignmentId),
    );
  }),

  listMine: asyncHandler(async (req, res) =>
    send(
      res,
      "Your task progress history retrieved successfully",
      await listMyTaskProgress(actorId(req)),
    ),
  ),

  review: asyncHandler(async (req, res) => {
    const { submissionId } = parse(taskProgressIdParamSchema, req.params);
    const data = await reviewTaskProgress(
      actorId(req),
      submissionId,
      parse(reviewTaskProgressSchema, req.body),
      req,
    );
    return send(res, "Task progress reviewed successfully", data);
  }),

  uploadEvidence: asyncHandler(async (req, res) => {
    const { submissionId } = parse(taskProgressIdParamSchema, req.params);
    if (!Buffer.isBuffer(req.body)) {
      throw new AppError(
        "Send evidence as a raw PDF, JPEG, or PNG request body",
        400,
      );
    }
    const mediaType = req.get("content-type")?.split(";")[0]?.trim() ?? "";
    const originalName = req.get("x-file-name") ?? "evidence";
    const data = await uploadTaskEvidence(
      actorId(req),
      submissionId,
      req.body,
      originalName,
      mediaType,
      req,
    );
    return send(res, "Task evidence uploaded successfully", data, 201);
  }),

  downloadEvidence: asyncHandler(async (req, res) => {
    const { evidenceId } = parse(taskEvidenceIdParamSchema, req.params);
    const evidence = await downloadTaskEvidence(actorId(req), evidenceId);
    res.setHeader("Content-Type", evidence.mediaType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(evidence.originalName)}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).send(evidence.data);
  }),
};
