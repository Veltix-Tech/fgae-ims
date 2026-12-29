import type { Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../../utils/AppError.js";
import {
  attendanceIdParamSchema,
  listVolunteerAttendanceQuerySchema,
  myVolunteerAttendanceQuerySchema,
  markVolunteerAttendanceSchema,
  projectAttendanceQuerySchema,
  projectIdParamSchema,
  updateVolunteerAttendanceSchema,
  volunteerAttendanceQuerySchema,
  volunteerIdParamSchema,
} from "./volunteerAttendance.schema.js";
import {
  getAttendanceByCompositeKey,
  getPendingAttendance as getPending,
  getProjectAttendance,
  getProjectAttendanceReport as getProjectReport,
  getVerifiedAttendance as getVerified,
  getVolunteerAttendance,
  getVolunteerAttendanceSummary as getVolunteerSummary,
  getVolunteerAttendanceToday,
  getMyVolunteerAttendance,
  listAttendanceRecords,
  markAttendance,
  rejectAttendanceRecord,
  updateAttendanceRecord,
  verifyAttendanceRecord,
} from "./volunteerAttendance.service.js";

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
  const id = req.auth?.userId;
  if (!id) throw new AppError("Authentication required", 401);
  return id;
};

const auditMetadata = (req: Request, id: string) => {
  const userAgent = req.get("user-agent");
  return {
    actorId: id,
    ...(req.ip ? { ipAddress: req.ip } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
};

const single = (res: Response, message: string, data: unknown, status = 200) =>
  res.status(status).json({
    success: true,
    message,
    data,
    metadata: { timestamp: new Date().toISOString() },
  });

export const markDailyAttendance = async (req: Request, res: Response) => {
  const id = actorId(req);
  const attendance = await markAttendance(
    id,
    parse(markVolunteerAttendanceSchema, req.body),
    auditMetadata(req, id),
  );
  single(res, "Volunteer attendance marked successfully", attendance, 201);
};

export const getMyTodayAttendance = async (req: Request, res: Response) => {
  const result = await getVolunteerAttendanceToday(actorId(req));
  single(res, "Today's volunteer attendance retrieved successfully", result);
};

export const getMyAttendanceHistory = async (req: Request, res: Response) => {
  const result = await getMyVolunteerAttendance(
    actorId(req),
    parse(myVolunteerAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Volunteer attendance history retrieved successfully",
    data: result.attendance,
    metadata: { pagination: result.pagination, timestamp: new Date().toISOString() },
  });
};

export const listAttendance = async (req: Request, res: Response) => {
  const result = await listAttendanceRecords(
    actorId(req),
    parse(listVolunteerAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Volunteer attendance records retrieved successfully",
    data: result.attendance,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const getAttendanceById = async (req: Request, res: Response) => {
  const params = parse(attendanceIdParamSchema, req.params);
  const record = await getAttendanceByCompositeKey(
    actorId(req),
    params.id,
    params.activityDate,
  );
  single(res, "Volunteer attendance record retrieved successfully", record);
};

export const listVolunteerAttendance = async (req: Request, res: Response) => {
  const params = parse(volunteerIdParamSchema, req.params);
  const result = await getVolunteerAttendance(
    actorId(req),
    params.volunteerId,
    parse(volunteerAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Volunteer attendance history retrieved successfully",
    data: result.attendance,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const listProjectAttendance = async (req: Request, res: Response) => {
  const params = parse(projectIdParamSchema, req.params);
  const result = await getProjectAttendance(
    actorId(req),
    params.projectId,
    parse(projectAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Project volunteer attendance retrieved successfully",
    data: result.attendance,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const patchAttendance = async (req: Request, res: Response) => {
  const id = actorId(req);
  const params = parse(attendanceIdParamSchema, req.params);
  const record = await updateAttendanceRecord(
    id,
    params.id,
    params.activityDate,
    parse(updateVolunteerAttendanceSchema, req.body),
    auditMetadata(req, id),
  );
  single(res, "Volunteer attendance updated successfully", record);
};

export const getPendingAttendance = async (req: Request, res: Response) => {
  const result = await getPending(
    actorId(req),
    parse(listVolunteerAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Pending volunteer attendance retrieved successfully",
    data: result.attendance,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const getVerifiedAttendance = async (req: Request, res: Response) => {
  const result = await getVerified(
    actorId(req),
    parse(listVolunteerAttendanceQuerySchema, req.query),
  );
  res.status(200).json({
    success: true,
    message: "Verified volunteer attendance retrieved successfully",
    data: result.attendance,
    metadata: {
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    },
  });
};

export const verifyAttendance = async (req: Request, res: Response) => {
  const id = actorId(req);
  const params = parse(attendanceIdParamSchema, req.params);
  const record = await verifyAttendanceRecord(
    id,
    params.id,
    params.activityDate,
    auditMetadata(req, id),
  );
  single(res, "Volunteer attendance verified successfully", record);
};

export const rejectAttendance = async (req: Request, res: Response) => {
  const id = actorId(req);
  const params = parse(attendanceIdParamSchema, req.params);
  const record = await rejectAttendanceRecord(
    id,
    params.id,
    params.activityDate,
    auditMetadata(req, id),
  );
  single(res, "Volunteer attendance rejected successfully", record);
};

export const getVolunteerAttendanceSummary = async (
  req: Request,
  res: Response,
) => {
  const params = parse(volunteerIdParamSchema, req.params);
  const result = await getVolunteerSummary(
    actorId(req),
    params.volunteerId,
    req.query,
  );
  single(res, "Volunteer attendance summary retrieved successfully", result);
};

export const getProjectAttendanceReport = async (
  req: Request,
  res: Response,
) => {
  const params = parse(projectIdParamSchema, req.params);
  const result = await getProjectReport(
    actorId(req),
    params.projectId,
    req.query,
  );
  single(res, "Project attendance report retrieved successfully", result);
};
