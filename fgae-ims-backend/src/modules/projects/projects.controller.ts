import type { Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../../utils/AppError.js";
import {
  createProjectSchema,
  updateProjectSchema,
  reviewProjectSchema,
  projectIdParamSchema,
  projectTaskParamSchema,
  listProjectsQuerySchema,
  createProjectTaskSchema,
  updateProjectTaskBodySchema,
} from "./projects.schema.js";
import type { ProjectService } from "./projects.service.js";

const parse = <T>(schema: ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new AppError(
      result.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }

  return result.data;
};

const actorId = (req: Request): string => {
  if (!req.auth?.userId) {
    throw new AppError("Authentication required", 401);
  }

  return req.auth.userId;
};

const send = (res: Response, message: string, data: unknown, status = 200) => {
  res.status(status).json({
    success: true,
    message,
    data,
    metadata: { timestamp: new Date().toISOString() },
  });
};

export const createProjectController = (service: ProjectService) => ({
  create: async (req: Request, res: Response) => {
    const data = await service.create(
      actorId(req),
      parse(createProjectSchema, req.body),
      { actorId: actorId(req), request: req },
    );
    send(res, "Project created successfully", data, 201);
  },

  list: async (req: Request, res: Response) => {
    const data = await service.list(
      actorId(req),
      parse(listProjectsQuerySchema, req.query),
    );
    send(res, "Projects retrieved successfully", data);
  },

  getById: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const data = await service.getById(actorId(req), projectId);
    send(res, "Project retrieved successfully", data);
  },

  update: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const data = await service.update(
      actorId(req),
      projectId,
      parse(updateProjectSchema, req.body),
      { actorId: actorId(req), request: req },
    );
    send(res, "Project updated successfully", data);
  },

  submit: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const data = await service.submit(actorId(req), projectId, {
      actorId: actorId(req),
      request: req,
    });
    send(res, "Project submitted successfully", data);
  },

  approve: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const actor = actorId(req);

    const data = await service.review(
      actor,
      projectId,
      parse(reviewProjectSchema, {
        ...(req.body ?? {}),
        decision: "APPROVE",
      }),
      { actorId: actor, request: req },
    );

    send(res, "Project approved successfully", data);
  },

  reject: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const actor = actorId(req);

    const data = await service.review(
      actor,
      projectId,
      parse(reviewProjectSchema, {
        ...req.body,
        decision: "REJECT",
      }),
      { actorId: actor, request: req },
    );

    send(res, "Project rejected successfully", data);
  },

  createTask: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const actor = actorId(req);
    const data = await service.createTask(
      actor,
      projectId,
      parse(createProjectTaskSchema, req.body),
      { actorId: actor, request: req },
    );
    send(res, "Project task created successfully", data, 201);
  },

  updateTask: async (req: Request, res: Response) => {
    const { projectId, taskId } = parse(projectTaskParamSchema, req.params);
    const actor = actorId(req);
    const data = await service.updateTask(
      actor,
      projectId,
      taskId,
      parse(updateProjectTaskBodySchema, req.body),
      { actorId: actor, request: req },
    );
    send(res, "Project task updated successfully", data);
  },

  listTasks: async (req: Request, res: Response) => {
    const { projectId } = parse(projectIdParamSchema, req.params);
    const data = await service.listTasks(actorId(req), projectId);
    send(res, "Project tasks retrieved successfully", data);
  },
});
