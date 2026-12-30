import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { getEthiopiaCurrentDate } from "../volunteers/ethiopianDate.js";
import { loadAccessContext } from "../auth/accessService.js";
import {
  hasScopeAccess,
  type UserAccessContext,
} from "../auth/accessPolicy.js";
import type {
  ListVolunteerAttendanceQuery,
  MarkVolunteerAttendanceInput,
  MyVolunteerAttendanceQuery,
  ProjectAttendanceQuery,
  UpdateVolunteerAttendanceInput,
  VolunteerAttendanceQuery,
} from "./volunteerAttendance.schema.js";

export type AttendanceAuditMetadata = {
  actorId: string;
  ipAddress?: string;
  userAgent?: string;
};

const attendanceInclude = {
  assignment: {
    include: {
      volunteer: {
        select: {
          id: true,
          volunteerNumber: true,
          person: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              grandFatherName: true,
            },
          },
        },
      },
      project: {
        select: {
          id: true,
          name: true,
          status: true,
          startDate: true,
          endDate: true,
          areaId: true,
        },
      },
      branch: { select: { id: true, code: true, name: true, areaId: true } },
      healthFacility: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
          branchId: true,
        },
      },
      supervisor: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
    },
  },
  verifiedBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
} satisfies Prisma.VolunteerAttendanceInclude;

const toDatabaseDate = (value: string): Date =>
  new Date(`${value}T00:00:00.000Z`);

const paginationResult = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const getActorAccess = async (actorId: string): Promise<UserAccessContext> => {
  const context = await loadAccessContext(actorId);
  if (!context) throw new AppError("User access is unavailable", 403);
  return context;
};

const scopeWhere = (
  context: UserAccessContext,
): Prisma.VolunteerAssignmentWhereInput => {
  if (context.role === "SUPER_ADMIN") return {};
  const conditions: Prisma.VolunteerAssignmentWhereInput[] = [];
  if (context.branchIds.length > 0) {
    conditions.push({ branchId: { in: [...context.branchIds] } });
  }
  if (context.areaIds.length > 0) {
    conditions.push({ branch: { areaId: { in: [...context.areaIds] } } });
  }
  return conditions.length > 0 ? { OR: conditions } : { branchId: { in: [] } };
};

const writeAuditLog = async (
  tx: Prisma.TransactionClient,
  metadata: AttendanceAuditMetadata,
  action: string,
  attendanceId: string,
  details: Prisma.InputJsonObject,
) => {
  await tx.auditLog.create({
    data: {
      actorId: metadata.actorId,
      action,
      entityType: "VOLUNTEER_ATTENDANCE",
      entityId: attendanceId,
      metadata: details,
      ipAddress: metadata.ipAddress ?? null,
      userAgent: metadata.userAgent ?? null,
    },
  });
};

const getVolunteerForUser = async (
  tx: Prisma.TransactionClient,
  userId: string,
) => {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      status: true,
      personId: true,
      person: {
        select: {
          volunteer: { select: { id: true, volunteerNumber: true } },
        },
      },
    },
  });
  if (
    !user ||
    user.status !== "ACTIVE" ||
    !user.personId ||
    !user.person?.volunteer
  ) {
    throw new AppError("Volunteer account not found", 404);
  }
  return user.person.volunteer;
};

export const markAttendance = async (
  actorId: string,
  input: MarkVolunteerAttendanceInput,
  metadata: AttendanceAuditMetadata,
  now: Date = new Date(),
) => {
  const activityDateValue = getEthiopiaCurrentDate(now);
  const activityDate = toDatabaseDate(activityDateValue);

  return prisma.$transaction(async (tx) => {
    const volunteer = await getVolunteerForUser(tx, actorId);
    const assignment = await tx.volunteerAssignment.findUnique({
      where: { id: input.assignmentId },
      include: {
        branch: { select: { id: true, areaId: true } },
      },
    });
    if (!assignment) throw new AppError("Volunteer deployment not found", 404);
    if (assignment.volunteerId !== volunteer.id) {
      throw new AppError("Volunteer does not belong to this deployment", 403);
    }
    if (assignment.status !== "ACTIVE") {
      throw new AppError(
        "Attendance can only be marked for an active deployment",
        409,
      );
    }
    if (
      assignment.startDate > activityDate ||
      (assignment.endDate !== null && assignment.endDate < activityDate)
    ) {
      throw new AppError("This deployment is not active today", 409);
    }

    const duplicate = await tx.volunteerAttendance.findUnique({
      where: {
        assignmentId_activityDate: {
          assignmentId: assignment.id,
          activityDate,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError("Attendance already submitted for today", 409);
    }

    let record;
    try {
      record = await tx.volunteerAttendance.create({
        data: {
          assignmentId: assignment.id,
          activityDate,
          status: "PRESENT",
          verificationStatus: "PENDING",
        },
        include: attendanceInclude,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError("Attendance already submitted for today", 409);
      }
      throw error;
    }

    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ATTENDANCE_MARKED",
      record.id,
      {
        assignmentId: assignment.id,
        activityDate: activityDateValue,
        status: "PRESENT",
      },
    );
    return record;
  });
};

export const getVolunteerAttendanceToday = async (
  actorId: string,
  now: Date = new Date(),
) => {
  const activityDateValue = getEthiopiaCurrentDate(now);
  const activityDate = toDatabaseDate(activityDateValue);
  const volunteer = await prisma.user.findUnique({
    where: { id: actorId },
    select: {
      person: { select: { volunteer: { select: { id: true } } } },
    },
  });
  if (!volunteer?.person?.volunteer) {
    throw new AppError("Volunteer account not found", 404);
  }

  const assignments = await prisma.volunteerAssignment.findMany({
    where: {
      volunteerId: volunteer.person.volunteer.id,
      status: "ACTIVE",
      startDate: { lte: activityDate },
      OR: [{ endDate: null }, { endDate: { gte: activityDate } }],
    },
    include: {
      project: { select: { id: true, name: true } },
      branch: { select: { id: true, name: true } },
      healthFacility: { select: { id: true, name: true } },
    },
    orderBy: { startDate: "asc" },
  });

  const assignmentIds = assignments.map((assignment) => assignment.id);
  const records = assignmentIds.length
    ? await prisma.volunteerAttendance.findMany({
        where: {
          assignmentId: { in: assignmentIds },
          activityDate,
        },
        select: {
          assignmentId: true,
          verificationStatus: true,
        },
      })
    : [];
  const byAssignment = new Map(
    records.map((record) => [record.assignmentId, record.verificationStatus]),
  );

  return {
    activityDate: activityDateValue,
    assignments: assignments.map((assignment) => {
      const verificationStatus = byAssignment.get(assignment.id) ?? null;
      return {
        assignmentId: assignment.id,
        project: assignment.project,
        branch: assignment.branch,
        healthFacility: assignment.healthFacility,
        attendanceStatus:
          verificationStatus === null ? "NOT_SUBMITTED" : verificationStatus,
        verificationStatus,
        canMarkAttendance: verificationStatus === null,
      };
    }),
  };
};

export const getMyVolunteerAttendance = async (
  actorId: string,
  query: MyVolunteerAttendanceQuery,
) =>
  prisma.$transaction(async (tx) => {
    const volunteer = await getVolunteerForUser(tx, actorId);
    const where: Prisma.VolunteerAttendanceWhereInput = {
      assignment: { volunteerId: volunteer.id },
      ...(query.startDate || query.endDate
        ? {
            activityDate: {
              ...(query.startDate
                ? { gte: toDatabaseDate(query.startDate) }
                : {}),
              ...(query.endDate
                ? { lte: toDatabaseDate(query.endDate) }
                : {}),
            },
          }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.verificationStatus
        ? { verificationStatus: query.verificationStatus }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [attendance, total] = await Promise.all([
      tx.volunteerAttendance.findMany({
        where,
        include: attendanceInclude,
        orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: query.limit,
      }),
      tx.volunteerAttendance.count({ where }),
    ]);
    return { attendance, pagination: paginationResult(query.page, query.limit, total) };
  });

export const listAttendanceRecords = async (
  actorId: string,
  query: ListVolunteerAttendanceQuery,
) => {
  const context = await getActorAccess(actorId);
  const scope = scopeWhere(context);
  const where: Prisma.VolunteerAttendanceWhereInput = {
    assignment: {
      ...scope,
      ...(query.assignmentId ? { id: query.assignmentId } : {}),
      ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.healthFacilityId
        ? { healthFacilityId: query.healthFacilityId }
        : {}),
      ...(query.supervisorId ? { supervisorId: query.supervisorId } : {}),
    },
    ...(query.activityDate
      ? { activityDate: toDatabaseDate(query.activityDate) }
      : {}),
    ...(query.startDate || query.endDate
      ? {
          activityDate: {
            ...(query.startDate
              ? { gte: toDatabaseDate(query.startDate) }
              : {}),
            ...(query.endDate ? { lte: toDatabaseDate(query.endDate) } : {}),
          },
        }
      : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.verificationStatus
      ? { verificationStatus: query.verificationStatus }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [attendance, total] = await Promise.all([
    prisma.volunteerAttendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAttendance.count({ where }),
  ]);
  return {
    attendance,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const getAttendanceByCompositeKey = async (
  actorId: string,
  attendanceId: string,
  activityDateValue: string,
) => {
  const context = await getActorAccess(actorId);
  const record = await prisma.volunteerAttendance.findUnique({
    where: {
      id_activityDate: {
        id: attendanceId,
        activityDate: toDatabaseDate(activityDateValue),
      },
    },
    include: attendanceInclude,
  });
  if (
    !record ||
    !hasScopeAccess(
      context,
      "BRANCH",
      record.assignment.branchId,
      record.assignment.branch.areaId,
    )
  ) {
    throw new AppError("Volunteer attendance record not found", 404);
  }
  return record;
};

export const getVolunteerAttendance = async (
  actorId: string,
  volunteerId: string,
  query: VolunteerAttendanceQuery,
) => {
  const context = await getActorAccess(actorId);
  const scope = scopeWhere(context);
  const volunteer = await prisma.volunteer.findUnique({
    where: { id: volunteerId },
    select: { id: true },
  });
  if (!volunteer) throw new AppError("Volunteer not found", 404);
  const scopeAssignment = await prisma.volunteerAssignment.findFirst({
    where: { volunteerId, ...scope },
    select: { id: true },
  });
  if (!scopeAssignment) throw new AppError("Volunteer not found", 404);

  const where: Prisma.VolunteerAttendanceWhereInput = {
    assignment: {
      ...scope,
      volunteerId,
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.assignmentId ? { id: query.assignmentId } : {}),
    },
    ...(query.startDate || query.endDate
      ? {
          activityDate: {
            ...(query.startDate
              ? { gte: toDatabaseDate(query.startDate) }
              : {}),
            ...(query.endDate ? { lte: toDatabaseDate(query.endDate) } : {}),
          },
        }
      : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.verificationStatus
      ? { verificationStatus: query.verificationStatus }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [attendance, total] = await Promise.all([
    prisma.volunteerAttendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAttendance.count({ where }),
  ]);
  return {
    attendance,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const getProjectAttendance = async (
  actorId: string,
  projectId: string,
  query: ProjectAttendanceQuery,
) => {
  const context = await getActorAccess(actorId);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, areaId: true },
  });
  if (!project) throw new AppError("Project not found", 404);
  const hasAccess =
    context.role === "SUPER_ADMIN" ||
    context.areaIds.includes(project.areaId) ||
    (context.branchIds.length > 0 &&
      (await prisma.branch.findFirst({
        where: { id: { in: [...context.branchIds] }, areaId: project.areaId },
        select: { id: true },
      })) !== null);
  if (!hasAccess) throw new AppError("Project not found", 404);

  const scope = scopeWhere(context);
  const where: Prisma.VolunteerAttendanceWhereInput = {
    assignment: {
      ...scope,
      projectId,
      ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
      ...(query.assignmentId ? { id: query.assignmentId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
    },
    ...(query.startDate || query.endDate
      ? {
          activityDate: {
            ...(query.startDate
              ? { gte: toDatabaseDate(query.startDate) }
              : {}),
            ...(query.endDate ? { lte: toDatabaseDate(query.endDate) } : {}),
          },
        }
      : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.verificationStatus
      ? { verificationStatus: query.verificationStatus }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [attendance, total] = await Promise.all([
    prisma.volunteerAttendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAttendance.count({ where }),
  ]);
  return {
    attendance,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const updateAttendanceRecord = async (
  actorId: string,
  attendanceId: string,
  activityDateValue: string,
  input: UpdateVolunteerAttendanceInput,
  metadata: AttendanceAuditMetadata,
) => {
  const context = await getActorAccess(actorId);
  const record = await prisma.volunteerAttendance.findUnique({
    where: {
      id_activityDate: {
        id: attendanceId,
        activityDate: toDatabaseDate(activityDateValue),
      },
    },
    include: attendanceInclude,
  });
  if (
    !record ||
    !hasScopeAccess(
      context,
      "BRANCH",
      record.assignment.branchId,
      record.assignment.branch.areaId,
    )
  ) {
    throw new AppError("Volunteer attendance record not found", 404);
  }
  if (record.verificationStatus !== "PENDING") {
    throw new AppError(
      "Verified or rejected attendance requires a separate authorized correction workflow",
      409,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.volunteerAttendance.update({
      where: {
        id_activityDate: {
          id: attendanceId,
          activityDate: toDatabaseDate(activityDateValue),
        },
      },
      data: input.status ? { status: input.status } : {},
      include: attendanceInclude,
    });
    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ATTENDANCE_CORRECTED",
      updated.id,
      {
        assignmentId: updated.assignmentId,
        activityDate: activityDateValue,
        correctedFields: Object.keys(input),
      },
    );
    return updated;
  });
};

const supervisorScopeWhere = (
  context: UserAccessContext,
  supervisorId: string,
): Prisma.VolunteerAttendanceWhereInput => ({
  assignment: {
    supervisorId,
    ...scopeWhere(context),
  },
});

export const getPendingAttendance = async (
  actorId: string,
  query: ListVolunteerAttendanceQuery,
) => {
  const context = await getActorAccess(actorId);
  if (context.role !== "FIELD_SUPERVISOR") {
    throw new AppError(
      "Only a field supervisor may review pending attendance",
      403,
    );
  }
  const where: Prisma.VolunteerAttendanceWhereInput = {
    verificationStatus: "PENDING",
    assignment: {
      supervisorId: actorId,
      ...scopeWhere(context),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.healthFacilityId
        ? { healthFacilityId: query.healthFacilityId }
        : {}),
      ...(query.assignmentId ? { id: query.assignmentId } : {}),
    },
  };
  return paginatedAttendance(where, query);
};

export const getVerifiedAttendance = async (
  actorId: string,
  query: ListVolunteerAttendanceQuery,
) => {
  const context = await getActorAccess(actorId);
  const scope = scopeWhere(context);
  const where: Prisma.VolunteerAttendanceWhereInput = {
    verificationStatus: "VERIFIED",
    assignment: {
      ...scope,
      ...(query.supervisorId ? { supervisorId: query.supervisorId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
    },
  };
  return paginatedAttendance(where, query);
};

const paginatedAttendance = async (
  baseWhere: Prisma.VolunteerAttendanceWhereInput,
  query: ListVolunteerAttendanceQuery,
) => {
  const where: Prisma.VolunteerAttendanceWhereInput = {
    ...baseWhere,
    ...(query.assignmentId ? { assignmentId: query.assignmentId } : {}),
    ...(query.activityDate
      ? { activityDate: toDatabaseDate(query.activityDate) }
      : {}),
    ...(query.startDate || query.endDate
      ? {
          activityDate: {
            ...(query.startDate
              ? { gte: toDatabaseDate(query.startDate) }
              : {}),
            ...(query.endDate ? { lte: toDatabaseDate(query.endDate) } : {}),
          },
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [attendance, total] = await Promise.all([
    prisma.volunteerAttendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ activityDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAttendance.count({ where }),
  ]);
  return {
    attendance,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

const findReviewableRecord = async (
  actorId: string,
  attendanceId: string,
  activityDateValue: string,
) => {
  const context = await getActorAccess(actorId);
  if (context.role !== "FIELD_SUPERVISOR") {
    throw new AppError("Only a field supervisor may review attendance", 403);
  }
  const record = await prisma.volunteerAttendance.findUnique({
    where: {
      id_activityDate: {
        id: attendanceId,
        activityDate: toDatabaseDate(activityDateValue),
      },
    },
    include: attendanceInclude,
  });
  if (
    !record ||
    record.assignment.supervisorId !== actorId ||
    !hasScopeAccess(
      context,
      "BRANCH",
      record.assignment.branchId,
      record.assignment.branch.areaId,
    )
  ) {
    throw new AppError("Volunteer attendance record not found", 404);
  }
  if (record.verificationStatus !== "PENDING") {
    throw new AppError("Attendance has already been processed", 409);
  }
  return record;
};

export const verifyAttendanceRecord = async (
  actorId: string,
  attendanceId: string,
  activityDateValue: string,
  metadata: AttendanceAuditMetadata,
) =>
  prisma.$transaction(async (tx) => {
    const record = await findReviewableRecord(
      actorId,
      attendanceId,
      activityDateValue,
    );
    const updated = await tx.volunteerAttendance.update({
      where: {
        id_activityDate: {
          id: record.id,
          activityDate: record.activityDate,
        },
      },
      data: {
        verificationStatus: "VERIFIED",
        verifiedById: actorId,
        verifiedAt: new Date(),
      },
      include: attendanceInclude,
    });
    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ATTENDANCE_VERIFIED",
      updated.id,
      {
        assignmentId: updated.assignmentId,
        activityDate: activityDateValue,
        verificationStatus: "VERIFIED",
      },
    );
    return updated;
  });

export const rejectAttendanceRecord = async (
  actorId: string,
  attendanceId: string,
  activityDateValue: string,
  metadata: AttendanceAuditMetadata,
) =>
  prisma.$transaction(async (tx) => {
    const record = await findReviewableRecord(
      actorId,
      attendanceId,
      activityDateValue,
    );
    const updated = await tx.volunteerAttendance.update({
      where: {
        id_activityDate: {
          id: record.id,
          activityDate: record.activityDate,
        },
      },
      data: {
        verificationStatus: "REJECTED",
        verifiedById: actorId,
        verifiedAt: new Date(),
      },
      include: attendanceInclude,
    });
    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ATTENDANCE_REJECTED",
      updated.id,
      {
        assignmentId: updated.assignmentId,
        activityDate: activityDateValue,
        verificationStatus: "REJECTED",
      },
    );
    return updated;
  });

const reportQueryDate = (value: unknown): string | undefined =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : undefined;

export const getVolunteerAttendanceSummary = async (
  actorId: string,
  volunteerId: string,
  query: unknown,
) => {
  const context = await getActorAccess(actorId);
  const raw =
    typeof query === "object" && query !== null
      ? (query as Record<string, unknown>)
      : {};
  const startDate = reportQueryDate(raw.startDate);
  const endDate = reportQueryDate(raw.endDate);
  if (
    (raw.startDate !== undefined && !startDate) ||
    (raw.endDate !== undefined && !endDate)
  ) {
    throw new AppError("Use YYYY-MM-DD format for date filters", 400);
  }
  if (startDate && endDate && startDate > endDate) {
    throw new AppError("End date cannot be earlier than start date", 400);
  }

  const volunteer = await prisma.volunteer.findUnique({
    where: { id: volunteerId },
    include: {
      person: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          grandFatherName: true,
        },
      },
    },
  });
  if (!volunteer) throw new AppError("Volunteer not found", 404);
  const scopedAssignment = await prisma.volunteerAssignment.findFirst({
    where: { volunteerId, ...scopeWhere(context) },
    select: { id: true },
  });
  if (!scopedAssignment) throw new AppError("Volunteer not found", 404);

  const where: Prisma.VolunteerAttendanceWhereInput = {
    assignment: {
      volunteerId,
      ...scopeWhere(context),
      ...(typeof raw.projectId === "string"
        ? { projectId: raw.projectId }
        : {}),
      ...(typeof raw.branchId === "string" ? { branchId: raw.branchId } : {}),
    },
    ...(startDate || endDate
      ? {
          activityDate: {
            ...(startDate ? { gte: toDatabaseDate(startDate) } : {}),
            ...(endDate ? { lte: toDatabaseDate(endDate) } : {}),
          },
        }
      : {}),
  };
  const records = await prisma.volunteerAttendance.findMany({
    where,
    select: { status: true, verificationStatus: true },
  });
  const statusCount = (status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") =>
    records.filter((record) => record.status === status).length;
  const verificationCount = (status: "PENDING" | "VERIFIED" | "REJECTED") =>
    records.filter((record) => record.verificationStatus === status).length;

  return {
    volunteer: {
      id: volunteer.id,
      volunteerNumber: volunteer.volunteerNumber,
      person: volunteer.person,
    },
    filters: { startDate: startDate ?? null, endDate: endDate ?? null },
    summary: {
      totalSubmitted: records.length,
      present: statusCount("PRESENT"),
      verified: verificationCount("VERIFIED"),
      pending: verificationCount("PENDING"),
      rejected: verificationCount("REJECTED"),
      absent: statusCount("ABSENT"),
      late: statusCount("LATE"),
      excused: statusCount("EXCUSED"),
    },
  };
};

export const getProjectAttendanceReport = async (
  actorId: string,
  projectId: string,
  query: unknown,
) => {
  const context = await getActorAccess(actorId);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, status: true, areaId: true },
  });
  if (!project) throw new AppError("Project not found", 404);
  const scope = scopeWhere(context);
  const raw =
    typeof query === "object" && query !== null
      ? (query as Record<string, unknown>)
      : {};
  const startDate = reportQueryDate(raw.startDate);
  const endDate = reportQueryDate(raw.endDate);
  if (
    (raw.startDate !== undefined && !startDate) ||
    (raw.endDate !== undefined && !endDate)
  ) {
    throw new AppError("Use YYYY-MM-DD format for date filters", 400);
  }
  if (startDate && endDate && startDate > endDate) {
    throw new AppError("End date cannot be earlier than start date", 400);
  }

  const where: Prisma.VolunteerAttendanceWhereInput = {
    assignment: {
      projectId,
      ...scope,
      ...(typeof raw.branchId === "string" ? { branchId: raw.branchId } : {}),
      ...(typeof raw.volunteerId === "string"
        ? { volunteerId: raw.volunteerId }
        : {}),
      ...(typeof raw.supervisorId === "string"
        ? { supervisorId: raw.supervisorId }
        : {}),
    },
    ...(typeof raw.verificationStatus === "string"
      ? {
          verificationStatus: raw.verificationStatus as
            "PENDING" | "VERIFIED" | "REJECTED",
        }
      : {}),
    ...(startDate || endDate
      ? {
          activityDate: {
            ...(startDate ? { gte: toDatabaseDate(startDate) } : {}),
            ...(endDate ? { lte: toDatabaseDate(endDate) } : {}),
          },
        }
      : {}),
  };
  const page = Math.max(1, Number(raw.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(raw.limit) || 20));
  const skip = (page - 1) * limit;
  const [records, total, aggregateRecords] = await Promise.all([
    prisma.volunteerAttendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
    }),
    prisma.volunteerAttendance.count({ where }),
    prisma.volunteerAttendance.findMany({
      where,
      select: {
        status: true,
        verificationStatus: true,
        assignment: { select: { volunteerId: true } },
      },
    }),
  ]);
  const countStatus = (status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") =>
    aggregateRecords.filter((record) => record.status === status).length;
  const countVerification = (status: "PENDING" | "VERIFIED" | "REJECTED") =>
    aggregateRecords.filter((record) => record.verificationStatus === status)
      .length;

  return {
    project,
    filters: {
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      verificationStatus:
        typeof raw.verificationStatus === "string"
          ? raw.verificationStatus
          : null,
    },
    summary: {
      totalRecords: total,
      uniqueVolunteers: new Set(
        aggregateRecords.map((record) => record.assignment.volunteerId),
      ).size,
      present: countStatus("PRESENT"),
      verified: countVerification("VERIFIED"),
      pending: countVerification("PENDING"),
      rejected: countVerification("REJECTED"),
      absent: countStatus("ABSENT"),
      late: countStatus("LATE"),
      excused: countStatus("EXCUSED"),
    },
    data: records,
    pagination: paginationResult(page, limit, total),
  };
};
