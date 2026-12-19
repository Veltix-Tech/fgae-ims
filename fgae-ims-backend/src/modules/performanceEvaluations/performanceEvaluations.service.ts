import { Prisma } from "@prisma/client";
import type { Request } from "express";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createAuditLog } from "../../utils/audit.js";
import { hasPermission, hasScopeAccess } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import type {
  CreateEvaluationInput,
  ListEvaluationsQuery,
  ReviewEvaluationInput,
} from "./performanceEvaluations.schema.js";

const evaluationInclude = {
  taskAssignment: {
    include: {
      task: {
        include: {
          project: {
            select: {
              id: true,
              name: true,
              status: true,
              areaId: true,
              area: { select: { id: true, name: true, code: true } },
            },
          },
          department: { select: { id: true, code: true, name: true } },
        },
      },
      volunteerAssignment: {
        include: {
          volunteer: {
            include: {
              person: {
                select: {
                  firstName: true,
                  lastName: true,
                  user: { select: { id: true } },
                },
              },
              department: { select: { id: true, code: true, name: true } },
            },
          },
          supervisor: {
            select: { id: true, firstName: true, middleName: true, lastName: true },
          },
          branch: { select: { id: true, name: true, areaId: true } },
        },
      },
      progressSubmissions: {
        include: {
          reviews: {
            include: {
              reviewer: {
                select: {
                  id: true,
                  firstName: true,
                  middleName: true,
                  lastName: true,
                },
              },
            },
            orderBy: { reviewedAt: "asc" as const },
          },
          evidence: {
            select: {
              id: true,
              originalName: true,
              mediaType: true,
              byteSize: true,
              sha256: true,
              uploadedAt: true,
            },
          },
        },
        orderBy: { submittedAt: "asc" as const },
      },
    },
  },
  versions: {
    include: {
      createdBy: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
    },
    orderBy: { version: "asc" as const },
  },
  reviews: {
    include: {
      reviewer: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
      version: { select: { version: true, overallRating: true, feedback: true } },
    },
    orderBy: { reviewedAt: "asc" as const },
  },
  confirmedBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
} satisfies Prisma.PerformanceEvaluationInclude;

const getContext = async (actorId: string) => {
  const context = await loadAccessContext(actorId);
  if (!context) throw new AppError("Active user access required", 403);
  return context;
};

const currentVersion = <T extends { version: number }>(
  evaluation: { currentVersion: number; versions: T[] },
): T => {
  const version = evaluation.versions.find(
    (item) => item.version === evaluation.currentVersion,
  );
  if (!version) throw new AppError("Evaluation version is missing", 500);
  return version;
};

const assertSupervisorCanEvaluate = async (
  actorId: string,
  taskAssignmentId: string,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "FIELD_SUPERVISOR" ||
    !hasPermission(context, PERMISSIONS.TASK_EVALUATION_CREATE)
  ) {
    throw new AppError("You cannot prepare volunteer evaluations", 403);
  }
  const assignment = await prisma.taskAssignment.findUnique({
    where: { id: taskAssignmentId },
    include: {
      task: {
        include: {
          project: { select: { id: true, name: true, areaId: true } },
          supervisorAssignments: {
            where: { status: "ACTIVE" },
            select: { supervisorId: true },
          },
        },
      },
      volunteerAssignment: {
        select: {
          supervisorId: true,
          branchId: true,
          status: true,
          branch: { select: { areaId: true } },
          volunteer: {
            select: {
              departmentId: true,
              person: { select: { user: { select: { id: true } } } },
            },
          },
        },
      },
      progressSubmissions: {
        where: { status: "APPROVED" },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!assignment) throw new AppError("Task assignment not found", 404);
  if (
    assignment.status !== "COMPLETED" ||
    assignment.progressSubmissions.length === 0
  ) {
    throw new AppError(
      "Evaluation requires completed work with an approved progress submission",
      409,
    );
  }
  if (
    assignment.task.supervisorAssignments[0]?.supervisorId !== actorId ||
    assignment.task.departmentId !==
      assignment.volunteerAssignment.volunteer.departmentId ||
    !hasScopeAccess(
      context,
      "BRANCH",
      assignment.volunteerAssignment.branchId,
      assignment.volunteerAssignment.branch.areaId,
    )
  ) {
    throw new AppError("Task assignment not found", 404);
  }
  return { context, assignment };
};

export const submitPerformanceEvaluation = async (
  actorId: string,
  taskAssignmentId: string,
  input: CreateEvaluationInput,
  request?: Request,
) => {
  const { assignment } = await assertSupervisorCanEvaluate(
    actorId,
    taskAssignmentId,
  );
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.performanceEvaluation.findUnique({
        where: { taskAssignmentId },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
      });

      let evaluationId: string;
      let version: number;
      if (!existing) {
        const created = await tx.performanceEvaluation.create({
          data: {
            taskAssignmentId,
            status: "PENDING_CONFIRMATION",
            currentVersion: 1,
            versions: {
              create: {
                version: 1,
                overallRating: input.overallRating,
                feedback: input.feedback,
                strengths: input.strengths ?? null,
                areasForImprovement: input.areasForImprovement ?? null,
                createdById: actorId,
              },
            },
          },
          select: { id: true, currentVersion: true },
        });
        evaluationId = created.id;
        version = created.currentVersion;
      } else {
        const previous = existing.versions[0];
        if (
          existing.status !== "RETURNED_FOR_REVISION" ||
          previous?.createdById !== actorId
        ) {
          throw new AppError(
            "An evaluation already exists and is not available for revision",
            409,
          );
        }
        version = existing.currentVersion + 1;
        evaluationId = existing.id;
        await tx.performanceEvaluation.update({
          where: { id: existing.id, status: "RETURNED_FOR_REVISION" },
          data: {
            status: "PENDING_CONFIRMATION",
            currentVersion: version,
            confirmedById: null,
            confirmedAt: null,
            versions: {
              create: {
                version,
                overallRating: input.overallRating,
                feedback: input.feedback,
                strengths: input.strengths ?? null,
                areasForImprovement: input.areasForImprovement ?? null,
                createdById: actorId,
              },
            },
          },
        });
      }

      await createAuditLog(tx, {
        actorId,
        action: existing ? "UPDATE" : "CREATE",
        entity: "PERFORMANCE_EVALUATION",
        entityId: evaluationId,
        ...(request ? { request } : {}),
        scope: {
          areaId: assignment.task.project.areaId,
          branchId: assignment.volunteerAssignment.branchId,
        },
        oldValues: existing
          ? {
              status: existing.status,
              currentVersion: existing.currentVersion,
            }
          : null,
        newValues: {
          status: "PENDING_CONFIRMATION",
          version,
          overallRating: input.overallRating,
          taskAssignmentId,
        },
      });
      return tx.performanceEvaluation.findUniqueOrThrow({
        where: { id: evaluationId },
        include: evaluationInclude,
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
};

const assertManagerCanReview = async (
  actorId: string,
  evaluationId: string,
) => {
  const context = await getContext(actorId);
  if (
    !hasPermission(context, PERMISSIONS.TASK_EVALUATION_CONFIRM) ||
    !["PROJECT_MANAGER", "AREA_MANAGER", "SUPER_ADMIN"].includes(context.role)
  ) {
    throw new AppError("You cannot confirm volunteer evaluations", 403);
  }
  const evaluation = await prisma.performanceEvaluation.findUnique({
    where: { id: evaluationId },
    include: evaluationInclude,
  });
  if (!evaluation) throw new AppError("Evaluation not found", 404);
  if (
    !hasScopeAccess(
      context,
      "AREA",
      evaluation.taskAssignment.task.project.areaId,
    )
  ) {
    throw new AppError("Evaluation not found", 404);
  }
  return { context, evaluation };
};

export const reviewPerformanceEvaluation = async (
  actorId: string,
  evaluationId: string,
  input: ReviewEvaluationInput,
  request?: Request,
) => {
  const { evaluation } = await assertManagerCanReview(actorId, evaluationId);
  if (evaluation.status !== "PENDING_CONFIRMATION") {
    throw new AppError("Only pending evaluations can be reviewed", 409);
  }
  const version = currentVersion(evaluation);
  if (version.createdById === actorId) {
    throw new AppError("An evaluator cannot confirm their own evaluation", 403);
  }

  return prisma.$transaction(async (tx) => {
    const newStatus =
      input.decision === "CONFIRMED"
        ? "CONFIRMED"
        : "RETURNED_FOR_REVISION";
    const updatedCount = await tx.performanceEvaluation.updateMany({
      where: {
        id: evaluationId,
        status: "PENDING_CONFIRMATION",
        currentVersion: evaluation.currentVersion,
      },
      data: {
        status: newStatus,
        confirmedById:
          input.decision === "CONFIRMED" ? actorId : null,
        confirmedAt:
          input.decision === "CONFIRMED" ? new Date() : null,
      },
    });
    if (updatedCount.count !== 1) {
      throw new AppError("Evaluation changed before review completed", 409);
    }

    const review = await tx.performanceEvaluationReview.create({
      data: {
        evaluationId,
        versionId: version.id,
        reviewerId: actorId,
        decision: input.decision,
        notes: input.notes ?? null,
      },
    });
    await createAuditLog(tx, {
      actorId,
      action: input.decision === "CONFIRMED" ? "APPROVE" : "REJECT",
      entity: "PERFORMANCE_EVALUATION",
      entityId: evaluationId,
      ...(request ? { request } : {}),
      scope: {
        areaId: evaluation.taskAssignment.task.project.areaId,
        branchId: evaluation.taskAssignment.volunteerAssignment.branchId,
      },
      oldValues: { status: evaluation.status },
      newValues: {
        status: newStatus,
        version: evaluation.currentVersion,
        reviewId: review.id,
        notes: input.notes ?? null,
      },
    });
    return tx.performanceEvaluation.findUniqueOrThrow({
      where: { id: evaluationId },
      include: evaluationInclude,
    });
  });
};

const assertCanReadEvaluation = async (
  actorId: string,
  evaluationId: string,
) => {
  const context = await getContext(actorId);
  const evaluation = await prisma.performanceEvaluation.findUnique({
    where: { id: evaluationId },
    include: evaluationInclude,
  });
  if (!evaluation) throw new AppError("Evaluation not found", 404);
  const volunteerUserId =
    evaluation.taskAssignment.volunteerAssignment.volunteer.person.user?.id;

  if (context.role === "VOLUNTEER") {
    if (
      !hasPermission(context, PERMISSIONS.TASK_EVALUATION_OWN_READ) ||
      volunteerUserId !== actorId ||
      evaluation.status !== "CONFIRMED"
    ) {
      throw new AppError("Evaluation not found", 404);
    }
    return { context, evaluation, isVolunteer: true };
  }

  if (!hasPermission(context, PERMISSIONS.TASK_EVALUATION_READ)) {
    throw new AppError("You cannot view volunteer evaluations", 403);
  }
  const preparedByActor = evaluation.versions.some(
    (item) => item.createdById === actorId,
  );
  if (
    context.role === "FIELD_SUPERVISOR"
      ? !preparedByActor
      : !hasScopeAccess(
          context,
          "AREA",
          evaluation.taskAssignment.task.project.areaId,
        )
  ) {
    throw new AppError("Evaluation not found", 404);
  }
  return { context, evaluation, isVolunteer: false };
};

export const getPerformanceEvaluation = async (
  actorId: string,
  evaluationId: string,
) => {
  const { evaluation, isVolunteer } = await assertCanReadEvaluation(
    actorId,
    evaluationId,
  );
  if (isVolunteer) {
    const version = currentVersion(evaluation);
    return {
      id: evaluation.id,
      status: evaluation.status,
      confirmedAt: evaluation.confirmedAt,
      version: {
        overallRating: version.overallRating,
        feedback: version.feedback,
        strengths: version.strengths,
        areasForImprovement: version.areasForImprovement,
        evaluationDate: version.evaluationDate,
      },
      task: evaluation.taskAssignment.task,
      project: evaluation.taskAssignment.task.project,
      department: evaluation.taskAssignment.task.department,
    };
  }
  return evaluation;
};

export const listMyConfirmedEvaluations = async (actorId: string) => {
  const context = await getContext(actorId);
  if (
    context.role !== "VOLUNTEER" ||
    !hasPermission(context, PERMISSIONS.TASK_EVALUATION_OWN_READ)
  ) {
    throw new AppError("You cannot view volunteer evaluations", 403);
  }
  const evaluations = await prisma.performanceEvaluation.findMany({
    where: {
      status: "CONFIRMED",
      taskAssignment: {
        volunteerAssignment: {
          volunteer: { person: { user: { is: { id: actorId } } } },
        },
      },
    },
    include: evaluationInclude,
    orderBy: [{ confirmedAt: "desc" }, { id: "asc" }],
  });
  return evaluations.map((evaluation) => {
    const version = currentVersion(evaluation);
    return {
      id: evaluation.id,
      status: evaluation.status,
      confirmedAt: evaluation.confirmedAt,
      version: {
        overallRating: version.overallRating,
        feedback: version.feedback,
        strengths: version.strengths,
        areasForImprovement: version.areasForImprovement,
        evaluationDate: version.evaluationDate,
      },
      task: evaluation.taskAssignment.task,
      project: evaluation.taskAssignment.task.project,
      department: evaluation.taskAssignment.task.department,
    };
  });
};

const buildManagementWhere = (
  query: ListEvaluationsQuery,
  areaIds: readonly string[],
  isSuperAdmin: boolean,
) => {
  const filters: Prisma.Sql[] = [];
  if (!isSuperAdmin) {
    filters.push(
      areaIds.length
        ? Prisma.sql`p."areaId" IN (${Prisma.join([...areaIds])})`
        : Prisma.sql`FALSE`,
    );
  }
  if (query.status) {
    filters.push(Prisma.sql`e."status"::text = ${query.status}`);
  }
  if (query.projectId) filters.push(Prisma.sql`p."id" = ${query.projectId}::uuid`);
  if (query.departmentId) filters.push(Prisma.sql`t."departmentId" = ${query.departmentId}::uuid`);
  if (query.volunteerId) filters.push(Prisma.sql`va."volunteerId" = ${query.volunteerId}::uuid`);
  if (query.supervisorId) filters.push(Prisma.sql`v."createdById" = ${query.supervisorId}::uuid`);
  if (query.minRating !== undefined) {
    filters.push(Prisma.sql`v."overallRating" >= ${query.minRating}`);
  }
  if (query.maxRating !== undefined) {
    filters.push(Prisma.sql`v."overallRating" <= ${query.maxRating}`);
  }
  if (query.startDate) {
    filters.push(Prisma.sql`v."evaluationDate" >= ${new Date(`${query.startDate}T00:00:00.000Z`)}`);
  }
  if (query.endDate) {
    filters.push(Prisma.sql`v."evaluationDate" < ${new Date(`${query.endDate}T00:00:00.000Z`)} + INTERVAL '1 day'`);
  }
  return filters.length > 0 ? Prisma.join(filters, " AND ") : Prisma.sql`TRUE`;
};

export const listPerformanceEvaluations = async (
  actorId: string,
  query: ListEvaluationsQuery,
) => {
  const context = await getContext(actorId);
  if (
    !hasPermission(context, PERMISSIONS.TASK_EVALUATION_READ) ||
    context.role === "VOLUNTEER"
  ) {
    throw new AppError("You cannot view management evaluations", 403);
  }
  const isSupervisor = context.role === "FIELD_SUPERVISOR";
  if (!isSupervisor && !["PROJECT_MANAGER", "AREA_MANAGER", "SUPER_ADMIN"].includes(context.role)) {
    throw new AppError("You cannot view management evaluations", 403);
  }
  const scopeFilter = isSupervisor
    ? Prisma.sql`v."createdById" = ${actorId}::uuid`
    : buildManagementWhere(
        query,
        context.areaIds,
        context.role === "SUPER_ADMIN",
      );
  const extraFilter = isSupervisor
    ? buildManagementWhere(
        {
          ...query,
          status: undefined,
          supervisorId: undefined,
          minRating: undefined,
          maxRating: undefined,
          startDate: undefined,
          endDate: undefined,
        },
        context.areaIds,
        true,
      )
    : Prisma.sql`TRUE`;
  const whereSql = Prisma.sql`${scopeFilter} AND ${extraFilter}`;
  const skip = (query.page - 1) * query.limit;
  const rows = await prisma.$queryRaw<Array<{ id: string; total: bigint }>>(
    Prisma.sql`
      SELECT e."id", COUNT(*) OVER() AS "total"
      FROM "performance_evaluations" e
      JOIN "task_assignments" ta ON ta."id" = e."taskAssignmentId"
      JOIN "tasks" t ON t."id" = ta."taskId"
      JOIN "projects" p ON p."id" = t."projectId"
      JOIN "volunteer_assignments" va ON va."id" = ta."volunteerAssignmentId"
      JOIN "performance_evaluation_versions" v
        ON v."evaluationId" = e."id" AND v."version" = e."currentVersion"
      WHERE ${whereSql}
      ORDER BY e."createdAt" DESC, e."id" ASC
      LIMIT ${query.limit} OFFSET ${skip}
    `,
  );
  const ids = rows.map((row) => row.id);
  const records = ids.length
    ? await prisma.performanceEvaluation.findMany({
        where: { id: { in: ids } },
        include: evaluationInclude,
      })
    : [];
  const byId = new Map(records.map((record) => [record.id, record]));
  return {
    evaluations: ids.flatMap((id) => {
      const record = byId.get(id);
      if (!record) return [];
      return [{ ...record, current: currentVersion(record) }];
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: Number(rows[0]?.total ?? 0),
      totalPages: Math.ceil(Number(rows[0]?.total ?? 0) / query.limit),
    },
  };
};

export const getVolunteerPerformanceSummary = async (
  actorId: string,
  volunteerId: string,
) => {
  const context = await getContext(actorId);
  if (
    !hasPermission(context, PERMISSIONS.TASK_PERFORMANCE_REPORT) ||
    !["PROJECT_MANAGER", "AREA_MANAGER", "SUPER_ADMIN"].includes(context.role)
  ) {
    throw new AppError("You cannot view performance summaries", 403);
  }
  const volunteer = await prisma.volunteer.findUnique({
    where: { id: volunteerId },
    select: {
      id: true,
      volunteerNumber: true,
      department: { select: { id: true, code: true, name: true } },
      person: { select: { firstName: true, lastName: true } },
      assignments: {
        where: { status: { in: ["ACTIVE", "COMPLETED"] } },
        select: {
          projectId: true,
          branch: { select: { areaId: true } },
        },
      },
    },
  });
  if (!volunteer) throw new AppError("Volunteer not found", 404);
  if (
    context.role !== "SUPER_ADMIN" &&
    !volunteer.assignments.some((item) =>
      hasScopeAccess(context, "AREA", item.branch.areaId),
    )
  ) {
    throw new AppError("Volunteer not found", 404);
  }

  const rows = await prisma.$queryRaw<
    Array<{ count: bigint; average: number | null }>
  >(Prisma.sql`
    SELECT COUNT(*) AS "count", AVG(v."overallRating")::float AS "average"
    FROM "performance_evaluations" e
    JOIN "task_assignments" ta ON ta."id" = e."taskAssignmentId"
    JOIN "tasks" t ON t."id" = ta."taskId"
    JOIN "projects" p ON p."id" = t."projectId"
    JOIN "volunteer_assignments" va ON va."id" = ta."volunteerAssignmentId"
    JOIN "performance_evaluation_versions" v
      ON v."evaluationId" = e."id" AND v."version" = e."currentVersion"
    WHERE e."status" = 'CONFIRMED' AND va."volunteerId" = ${volunteerId}::uuid
      ${context.role === "SUPER_ADMIN" ? Prisma.empty : Prisma.sql`AND p."areaId" IN (${Prisma.join([...context.areaIds])})`}
  `);
  return {
    volunteer: {
      id: volunteer.id,
      volunteerNumber: volunteer.volunteerNumber,
      person: volunteer.person,
      department: volunteer.department,
    },
    confirmedEvaluationCount: Number(rows[0]?.count ?? 0),
    averageConfirmedRating: rows[0]?.average ?? null,
    ratingScale: "1-10",
  };
};
