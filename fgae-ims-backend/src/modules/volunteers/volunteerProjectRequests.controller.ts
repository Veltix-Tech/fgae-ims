import type { Request, Response } from "express";
import { AppError } from "../../utils/AppError.js";
import { approveProjectRequest, getProjectRequest, listProjectRequests, rejectProjectRequest } from "./volunteerProjectRequests.service.js";
import { approveProjectRequestSchema, listProjectRequestsQuerySchema, projectRequestIdParamsSchema, rejectProjectRequestSchema } from "./volunteerProjectRequests.schema.js";

const actorId = (req: Request) => {
  if (!req.auth?.userId) throw new AppError("Authentication required", 401);
  return req.auth.userId;
};
const parse = <T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } }, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError(parsed.error.issues.map((issue) => issue.message).join("; "), 400);
  return parsed.data;
};

export const listRequests = async (req: Request, res: Response) => res.json({ success: true, data: (await listProjectRequests(actorId(req), parse(listProjectRequestsQuerySchema, req.query))) });
export const getRequest = async (req: Request, res: Response) => res.json({ success: true, data: await getProjectRequest(actorId(req), parse(projectRequestIdParamsSchema, req.params).id) });
export const approveRequest = async (req: Request, res: Response) => res.status(200).json({ success: true, data: await approveProjectRequest(actorId(req), parse(projectRequestIdParamsSchema, req.params).id, parse(approveProjectRequestSchema, req.body)) });
export const rejectRequest = async (req: Request, res: Response) => res.status(200).json({ success: true, data: await rejectProjectRequest(actorId(req), parse(projectRequestIdParamsSchema, req.params).id, parse(rejectProjectRequestSchema, req.body).rejectionReason) });
