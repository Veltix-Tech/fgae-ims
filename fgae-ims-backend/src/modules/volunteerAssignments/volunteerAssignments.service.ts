import { Prisma } from "@prisma/client";
import type { UserAccessContext } from "../auth/accessPolicy.js";
import { hasScopeAccess } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { getEthiopiaCurrentDate } from "../volunteers/ethiopianDate.js";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import type {
  CreateVolunteerAssignmentInput,
  ListVolunteerAssignmentsQuery,
  RelatedAssignmentsQuery,
  UpdateVolunteerAssignmentInput,
} from "./volunteerAssignments.schema.js";
import {
  canDeployVolunteers,
  getProjectStatusAfterDeployment,
  type ProjectStatus,
} from "../projects/projects.workflow.js";

const assignmentInclude = {
  volunteer: {
    select: {
      id: true,
      volunteerNumber: true,
      person: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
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
  branch: {
    select: {
      id: true,
      code: true,
      name: true,
      areaId: true,
    },
  },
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
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
    },
  },
} satisfies Prisma.VolunteerAssignmentInclude;

export type AssignmentAuditMetadata = {
  actorId: string;
  ipAddress?: string;
  userAgent?: string;
};

const getActorAccess = async (actorId: string): Promise<UserAccessContext> => {
  const context = await loadAccessContext(actorId);
  if (!context) {
    throw new AppError("User access is unavailable", 403);
  }
  return context;
};

const scopedOrganizationalAssignmentWhere = (context: UserAccessContext) => ({
  revokedAt: null,
  ...(context.role === "SUPER_ADMIN"
    ? {}
    : {
        OR: [
          { branchId: { in: [...context.branchIds] } },
          { areaId: { in: [...context.areaIds] } },
        ],
      }),
});

export const getVolunteerAssignmentFacilities = async (actorId: string) => {
  const context = await getActorAccess(actorId);
  return prisma.healthFacility.findMany({
    where: {
      status: "ACTIVE",
      branch: {
        status: "ACTIVE",
        ...(context.role === "SUPER_ADMIN"
          ? {}
          : {
              OR: [
                { id: { in: [...context.branchIds] } },
                { areaId: { in: [...context.areaIds] } },
              ],
            }),
      },
    },
    select: {
      id: true,
      branchId: true,
      code: true,
      name: true,
      status: true,
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
};

export const getVolunteerAssignmentSupervisors = async (actorId: string) => {
  const context = await getActorAccess(actorId);
  const supervisors = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      roleAssignments: {
        some: {
          revokedAt: null,
          role: { code: "FIELD_SUPERVISOR" },
        },
      },
      assignments: {
        some: scopedOrganizationalAssignmentWhere(context),
      },
    },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      roleAssignments: {
        where: { revokedAt: null },
        select: { role: { select: { code: true } } },
      },
      assignments: {
        where: scopedOrganizationalAssignmentWhere(context),
        select: { branchId: true, areaId: true },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
  });

  return supervisors
    .filter(
      (supervisor) =>
        supervisor.roleAssignments.length === 1 &&
        supervisor.roleAssignments[0]?.role.code === "FIELD_SUPERVISOR",
    )
    .map((supervisor) => ({
      id: supervisor.id,
      name: [supervisor.firstName, supervisor.middleName, supervisor.lastName]
        .filter(Boolean)
        .join(" "),
      branchIds: supervisor.assignments.flatMap((assignment) =>
        assignment.branchId ? [assignment.branchId] : [],
      ),
      areaIds: supervisor.assignments.flatMap((assignment) =>
        assignment.areaId ? [assignment.areaId] : [],
      ),
    }));
};

const getAssignmentScopeWhere = (
  context: UserAccessContext,
): Prisma.VolunteerAssignmentWhereInput => {
  if (context.role === "SUPER_ADMIN") {
    return {};
  }

  const scopeConditions: Prisma.VolunteerAssignmentWhereInput[] = [];
  if (context.branchIds.length > 0) {
    scopeConditions.push({
      branchId: { in: [...context.branchIds] },
    });
  }
  if (context.areaIds.length > 0) {
    scopeConditions.push({
      branch: { areaId: { in: [...context.areaIds] } },
    });
  }

  return scopeConditions.length > 0
    ? { OR: scopeConditions }
    : { branchId: { in: [] } };
};

const paginationResult = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const toDatabaseDate = (value: string): Date =>
  new Date(`${value}T00:00:00.000Z`);

const writeAuditLog = async (
  tx: Prisma.TransactionClient,
  metadata: AssignmentAuditMetadata,
  action: string,
  assignmentId: string,
  details: Prisma.InputJsonObject,
): Promise<void> => {
  await tx.auditLog.create({
    data: {
      actorId: metadata.actorId,
      action,
      entityType: "VOLUNTEER_ASSIGNMENT",
      entityId: assignmentId,
      metadata: details,
      ipAddress: metadata.ipAddress ?? null,
      userAgent: metadata.userAgent ?? null,
    },
  });
};

const validateSupervisor = async (
  tx: Prisma.TransactionClient,
  supervisorId: string,
  branchId: string,
  areaId: string,
): Promise<void> => {
  const supervisor = await tx.user.findUnique({
    where: { id: supervisorId },
    select: {
      status: true,
      roleAssignments: {
        where: { revokedAt: null },
        select: { role: { select: { code: true } } },
      },
      assignments: {
        where: { revokedAt: null },
        select: { areaId: true, branchId: true },
      },
    },
  });

  const roleAssignment = supervisor?.roleAssignments[0];
  if (
    !supervisor ||
    supervisor.status !== "ACTIVE" ||
    supervisor.roleAssignments.length !== 1 ||
    roleAssignment?.role.code !== "FIELD_SUPERVISOR"
  ) {
    throw new AppError(
      "Supervisor must be an active user with the FIELD_SUPERVISOR role",
      400,
    );
  }

  const context: UserAccessContext = {
    role: roleAssignment.role.code,
    rolePermissions: [],
    areaIds: supervisor.assignments.flatMap((assignment) =>
      assignment.areaId === null ? [] : [assignment.areaId],
    ),
    branchIds: supervisor.assignments.flatMap((assignment) =>
      assignment.branchId === null ? [] : [assignment.branchId],
    ),
  };

  if (!hasScopeAccess(context, "BRANCH", branchId, areaId)) {
    throw new AppError(
      "Supervisor is not assigned to the selected branch or area",
      400,
    );
  }
};

export const createVolunteerAssignment = async (
  input: CreateVolunteerAssignmentInput,
  metadata: AssignmentAuditMetadata,
) => {
  const actorAccess = await getActorAccess(metadata.actorId);

  return prisma.$transaction(async (tx) => {
    const volunteer = await tx.volunteer.findUnique({
      where: { id: input.volunteerId },
      select: { id: true },
    });
    if (!volunteer) {
      throw new AppError("Volunteer does not exist", 400);
    }

    const project = await tx.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, areaId: true, status: true },
    });
    if (!project) {
      throw new AppError("Project does not exist", 400);
    }

    const projectStatus = String(project.status);

    if (!canDeployVolunteers(projectStatus as ProjectStatus)) {
      throw new AppError("Project must be approved before deployment", 409);
    }

    const branch = await tx.branch.findUnique({
      where: { id: input.branchId },
      select: { id: true, areaId: true, status: true },
    });
    if (!branch) {
      throw new AppError("Branch does not exist", 400);
    }
    if (branch.status !== "ACTIVE") {
      throw new AppError("Branch must be active", 409);
    }
    if (branch.areaId !== project.areaId) {
      throw new AppError("Branch must belong to the project's area", 400);
    }
    if (!hasScopeAccess(actorAccess, "BRANCH", branch.id, branch.areaId)) {
      throw new AppError("You cannot access this branch", 403);
    }

    if (input.healthFacilityId) {
      const facility = await tx.healthFacility.findUnique({
        where: { id: input.healthFacilityId },
        select: { id: true, branchId: true, status: true },
      });
      if (!facility) {
        throw new AppError("Health facility does not exist", 400);
      }
      if (facility.status !== "ACTIVE") {
        throw new AppError("Health facility must be active", 409);
      }
      if (facility.branchId !== branch.id) {
        throw new AppError(
          "Health facility must belong to the selected branch",
          400,
        );
      }
    }

    await validateSupervisor(tx, input.supervisorId, branch.id, branch.areaId);

    const assignment = await tx.volunteerAssignment.create({
      data: {
        volunteerId: volunteer.id,
        projectId: project.id,
        branchId: branch.id,
        healthFacilityId: input.healthFacilityId ?? null,
        supervisorId: input.supervisorId,
        startDate: toDatabaseDate(input.startDate),
        endDate: input.endDate ? toDatabaseDate(input.endDate) : null,
        status: "ACTIVE",
      },
      include: assignmentInclude,
    });

    const nextProjectStatus = getProjectStatusAfterDeployment(
      projectStatus as ProjectStatus,
    );

    if (nextProjectStatus !== projectStatus) {
      await tx.project.update({
        where: { id: project.id },
        data: {
          status: nextProjectStatus as NonNullable<
            Prisma.ProjectUpdateInput["status"]
          >,
        },
      });
    }

    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ASSIGNMENT_CREATED",
      assignment.id,
      {
        projectId: project.id,
        branchId: branch.id,
        volunteerId: volunteer.id,
      },
    );

    return assignment;
  });
};

export const getVolunteerAssignments = async (
  actorId: string,
  query: ListVolunteerAssignmentsQuery,
) => {
  const context = await getActorAccess(actorId);
  const where: Prisma.VolunteerAssignmentWhereInput = {
    ...getAssignmentScopeWhere(context),
    ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.healthFacilityId
      ? { healthFacilityId: query.healthFacilityId }
      : {}),
    ...(query.supervisorId ? { supervisorId: query.supervisorId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startDate ? { startDate: toDatabaseDate(query.startDate) } : {}),
    ...(query.endDate ? { endDate: toDatabaseDate(query.endDate) } : {}),
  };
  const skip = (query.page - 1) * query.limit;

  const [assignments, total] = await Promise.all([
    prisma.volunteerAssignment.findMany({
      where,
      include: assignmentInclude,
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAssignment.count({ where }),
  ]);

  return {
    assignments,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const getVolunteerAssignmentById = async (
  actorId: string,
  assignmentId: string,
) => {
  const context = await getActorAccess(actorId);
  const assignment = await prisma.volunteerAssignment.findFirst({
    where: {
      id: assignmentId,
      ...getAssignmentScopeWhere(context),
    },
    include: assignmentInclude,
  });

  if (!assignment) {
    throw new AppError("Volunteer deployment not found", 404);
  }
  return assignment;
};

export const getProjectVolunteerAssignments = async (
  actorId: string,
  projectId: string,
  query: RelatedAssignmentsQuery,
) => {
  const context = await getActorAccess(actorId);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, areaId: true },
  });
  if (!project) {
    throw new AppError("Project not found", 404);
  }

  const hasAreaAccess =
    context.role === "SUPER_ADMIN" || context.areaIds.includes(project.areaId);
  const hasBranchAccess =
    !hasAreaAccess &&
    context.branchIds.length > 0 &&
    (await prisma.branch.findFirst({
      where: {
        id: { in: [...context.branchIds] },
        areaId: project.areaId,
      },
      select: { id: true },
    })) !== null;
  if (!hasAreaAccess && !hasBranchAccess) {
    throw new AppError("Project not found", 404);
  }

  const where: Prisma.VolunteerAssignmentWhereInput = {
    projectId: project.id,
    ...getAssignmentScopeWhere(context),
    ...(query.status ? { status: query.status } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [assignments, total] = await Promise.all([
    prisma.volunteerAssignment.findMany({
      where,
      include: assignmentInclude,
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAssignment.count({ where }),
  ]);

  return {
    assignments,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const getSupervisorVolunteerAssignments = async (
  actorId: string,
  supervisorId: string,
  query: RelatedAssignmentsQuery,
) => {
  const context = await getActorAccess(actorId);
  const supervisor = await prisma.user.findUnique({
    where: { id: supervisorId },
    select: {
      status: true,
      roleAssignments: {
        where: { revokedAt: null },
        select: { role: { select: { code: true } } },
      },
      assignments: {
        where: { revokedAt: null },
        select: { areaId: true, branchId: true },
      },
    },
  });
  if (
    !supervisor ||
    supervisor.status !== "ACTIVE" ||
    supervisor.roleAssignments.length !== 1 ||
    supervisor.roleAssignments[0]?.role.code !== "FIELD_SUPERVISOR" ||
    !supervisor.assignments.some(
      (assignment) =>
        assignment.areaId !== null || assignment.branchId !== null,
    )
  ) {
    throw new AppError("Eligible supervisor not found", 404);
  }

  const where: Prisma.VolunteerAssignmentWhereInput = {
    supervisorId,
    ...getAssignmentScopeWhere(context),
    ...(query.status ? { status: query.status } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [assignments, total] = await Promise.all([
    prisma.volunteerAssignment.findMany({
      where,
      include: assignmentInclude,
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.volunteerAssignment.count({ where }),
  ]);

  return {
    assignments,
    pagination: paginationResult(query.page, query.limit, total),
  };
};

export const updateVolunteerAssignment = async (
  actorId: string,
  assignmentId: string,
  input: UpdateVolunteerAssignmentInput,
  metadata: AssignmentAuditMetadata,
) => {
  const context = await getActorAccess(actorId);
  const scopeWhere = getAssignmentScopeWhere(context);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.volunteerAssignment.findFirst({
      where: { id: assignmentId, ...scopeWhere },
      select: {
        id: true,
        projectId: true,
        branchId: true,
        healthFacilityId: true,
        supervisorId: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });
    if (!existing) {
      throw new AppError("Volunteer deployment not found", 404);
    }
    if (existing.status !== "ACTIVE") {
      throw new AppError("Only active deployments can be updated", 409);
    }

    const project = await tx.project.findUnique({
      where: { id: existing.projectId },
      select: { id: true, areaId: true },
    });
    if (!project) {
      throw new AppError("Project not found", 404);
    }

    const branchId = input.branchId ?? existing.branchId;
    const branch = await tx.branch.findUnique({
      where: { id: branchId },
      select: { id: true, areaId: true, status: true },
    });
    if (!branch) {
      throw new AppError("Branch does not exist", 400);
    }
    if (branch.status !== "ACTIVE") {
      throw new AppError("Branch must be active", 409);
    }
    if (branch.areaId !== project.areaId) {
      throw new AppError("Branch must belong to the project's area", 400);
    }
    if (!hasScopeAccess(context, "BRANCH", branch.id, branch.areaId)) {
      throw new AppError("You cannot access this branch", 403);
    }

    const healthFacilityId =
      input.healthFacilityId === undefined
        ? existing.healthFacilityId
        : input.healthFacilityId;
    if (healthFacilityId) {
      const facility = await tx.healthFacility.findUnique({
        where: { id: healthFacilityId },
        select: { id: true, branchId: true, status: true },
      });
      if (!facility) {
        throw new AppError("Health facility does not exist", 400);
      }
      if (facility.status !== "ACTIVE") {
        throw new AppError("Health facility must be active", 409);
      }
      if (facility.branchId !== branch.id) {
        throw new AppError(
          "Health facility must belong to the selected branch",
          400,
        );
      }
    }

    const supervisorId = input.supervisorId ?? existing.supervisorId;
    await validateSupervisor(tx, supervisorId, branch.id, branch.areaId);

    const startDate = input.startDate
      ? toDatabaseDate(input.startDate)
      : existing.startDate;
    const endDate =
      input.endDate === undefined
        ? existing.endDate
        : input.endDate === null
          ? null
          : toDatabaseDate(input.endDate);
    if (endDate && endDate < startDate) {
      throw new AppError("End date cannot be earlier than start date", 400);
    }

    const data: Prisma.VolunteerAssignmentUpdateManyMutationInput = {
      ...(input.branchId !== undefined ? { branchId } : {}),
      ...(input.healthFacilityId !== undefined ? { healthFacilityId } : {}),
      ...(input.supervisorId !== undefined ? { supervisorId } : {}),
      ...(input.startDate !== undefined ? { startDate } : {}),
      ...(input.endDate !== undefined ? { endDate } : {}),
    };
    const updated = await tx.volunteerAssignment.updateMany({
      where: {
        id: assignmentId,
        status: "ACTIVE",
        ...scopeWhere,
      },
      data,
    });
    if (updated.count !== 1) {
      throw new AppError(
        "Deployment changed before the update could be applied",
        409,
      );
    }

    await writeAuditLog(
      tx,
      metadata,
      "VOLUNTEER_ASSIGNMENT_UPDATED",
      assignmentId,
      { changedFields: Object.keys(input) },
    );

    const assignment = await tx.volunteerAssignment.findUnique({
      where: { id: assignmentId },
      include: assignmentInclude,
    });
    if (!assignment) {
      throw new AppError("Volunteer deployment not found", 404);
    }
    return assignment;
  });
};

const endVolunteerAssignment = async (
  actorId: string,
  assignmentId: string,
  status: "COMPLETED" | "TERMINATED",
  metadata: AssignmentAuditMetadata,
) => {
  const context = await getActorAccess(actorId);
  const scopeWhere = getAssignmentScopeWhere(context);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.volunteerAssignment.findFirst({
      where: { id: assignmentId, ...scopeWhere },
      select: {
        id: true,
        startDate: true,
        status: true,
      },
    });
    if (!existing) {
      throw new AppError("Volunteer deployment not found", 404);
    }
    if (existing.status !== "ACTIVE") {
      throw new AppError("Only active deployments can be ended", 409);
    }

    const endDateValue = getEthiopiaCurrentDate();
    const endDate = toDatabaseDate(endDateValue);
    if (endDate < existing.startDate) {
      throw new AppError("Deployment cannot end before its start date", 409);
    }

    const updated = await tx.volunteerAssignment.updateMany({
      where: {
        id: assignmentId,
        status: "ACTIVE",
        ...scopeWhere,
      },
      data: { status, endDate },
    });
    if (updated.count !== 1) {
      throw new AppError("Deployment is no longer active", 409);
    }

    await writeAuditLog(
      tx,
      metadata,
      status === "COMPLETED"
        ? "VOLUNTEER_ASSIGNMENT_COMPLETED"
        : "VOLUNTEER_ASSIGNMENT_TERMINATED",
      assignmentId,
      { endDate: endDateValue },
    );

    const assignment = await tx.volunteerAssignment.findUnique({
      where: { id: assignmentId },
      include: assignmentInclude,
    });
    if (!assignment) {
      throw new AppError("Volunteer deployment not found", 404);
    }
    return assignment;
  });
};

export const completeVolunteerAssignment = (
  actorId: string,
  assignmentId: string,
  metadata: AssignmentAuditMetadata,
) => endVolunteerAssignment(actorId, assignmentId, "COMPLETED", metadata);

export const terminateVolunteerAssignment = (
  actorId: string,
  assignmentId: string,
  metadata: AssignmentAuditMetadata,
) => endVolunteerAssignment(actorId, assignmentId, "TERMINATED", metadata);
