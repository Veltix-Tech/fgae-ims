import type { Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../../utils/AppError.js";
import {
  assignmentIdParamSchema,
  createVolunteerAssignmentSchema,
  listVolunteerAssignmentsQuerySchema,
  projectIdParamSchema,
  relatedAssignmentsQuerySchema,
  supervisorIdParamSchema,
  updateVolunteerAssignmentSchema,
} from "./volunteerAssignments.schema.js";
import {
  completeVolunteerAssignment,
  createVolunteerAssignment,
  getProjectVolunteerAssignments,
  getSupervisorVolunteerAssignments,
  getVolunteerAssignmentById,
  getVolunteerAssignments,
  getVolunteerAssignmentFacilities,
  getVolunteerAssignmentSupervisors,
  terminateVolunteerAssignment,
  updateVolunteerAssignment,
} from "./volunteerAssignments.service.js";

const parseRequestValue = <T>(schema: ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      result.error.issues.map((issue) => issue.message).join("; "),
      400,
    );
  }
  return result.data;
};

const getActorId = (req: Request): string => {
  const actorId = req.auth?.userId;
  if (!actorId) {
    throw new AppError("Authentication required", 401);
  }
  return actorId;
};

const getAuditMetadata = (req: Request, actorId: string) => {
  const userAgent = req.get("user-agent");
  return {
    actorId,
    ...(req.ip ? { ipAddress: req.ip } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
};

const sendSingle = (
  res: Response,
  message: string,
  data: unknown,
  statusCode = 200,
): void => {
  res.status(statusCode).json({
    success: true,
    message,
    data,
    metadata: { timestamp: new Date().toISOString() },
  });
};

export const createAssignment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const actorId = getActorId(req);
  const input = parseRequestValue(createVolunteerAssignmentSchema, req.body);
  const assignment = await createVolunteerAssignment(
    input,
    getAuditMetadata(req, actorId),
  );
  sendSingle(res, "Volunteer deployment created successfully", assignment, 201);
};

export const listAssignments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await getVolunteerAssignments(
    getActorId(req),
    parseRequestValue(listVolunteerAssignmentsQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Volunteer deployments retrieved successfully",
    data: result.assignments,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const getAssignment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const params = parseRequestValue(assignmentIdParamSchema, req.params);
  const assignment = await getVolunteerAssignmentById(
    getActorId(req),
    params.id,
  );
  sendSingle(res, "Volunteer deployment retrieved successfully", assignment);
};

export const listAssignmentFacilities = async (
  req: Request,
  res: Response,
): Promise<void> => {
  sendSingle(
    res,
    "Active health facilities retrieved successfully",
    await getVolunteerAssignmentFacilities(getActorId(req)),
  );
};

export const listAssignmentSupervisors = async (
  req: Request,
  res: Response,
): Promise<void> => {
  sendSingle(
    res,
    "Eligible Field Supervisors retrieved successfully",
    await getVolunteerAssignmentSupervisors(getActorId(req)),
  );
};

export const patchAssignment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const actorId = getActorId(req);
  const params = parseRequestValue(assignmentIdParamSchema, req.params);
  const input = parseRequestValue(updateVolunteerAssignmentSchema, req.body);
  const assignment = await updateVolunteerAssignment(
    actorId,
    params.id,
    input,
    getAuditMetadata(req, actorId),
  );
  sendSingle(res, "Volunteer deployment updated successfully", assignment);
};

export const completeAssignment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const actorId = getActorId(req);
  const params = parseRequestValue(assignmentIdParamSchema, req.params);
  const assignment = await completeVolunteerAssignment(
    actorId,
    params.id,
    getAuditMetadata(req, actorId),
  );
  sendSingle(res, "Volunteer deployment completed successfully", assignment);
};

export const terminateAssignment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const actorId = getActorId(req);
  const params = parseRequestValue(assignmentIdParamSchema, req.params);
  const assignment = await terminateVolunteerAssignment(
    actorId,
    params.id,
    getAuditMetadata(req, actorId),
  );
  sendSingle(res, "Volunteer deployment terminated successfully", assignment);
};

export const listProjectAssignments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const params = parseRequestValue(projectIdParamSchema, req.params);
  const result = await getProjectVolunteerAssignments(
    getActorId(req),
    params.projectId,
    parseRequestValue(relatedAssignmentsQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Project volunteer deployments retrieved successfully",
    data: result.assignments,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const listSupervisorAssignments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const params = parseRequestValue(supervisorIdParamSchema, req.params);
  const result = await getSupervisorVolunteerAssignments(
    getActorId(req),
    params.supervisorId,
    parseRequestValue(relatedAssignmentsQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Supervisor volunteer deployments retrieved successfully",
    data: result.assignments,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};
