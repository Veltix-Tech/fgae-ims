import { Prisma, type ProjectStatus } from "@prisma/client";

import prisma from "../../config/db.js";
import { hasPermission, hasScopeAccess, type UserAccessContext } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { AppError } from "../../utils/AppError.js";
import { canDeployVolunteers, getProjectStatusAfterDeployment } from "../projects/projects.workflow.js";
import type { ApproveProjectRequestInput, ListProjectRequestsQuery } from "./volunteerProjectRequests.schema.js";

const requestInclude = {
  project: { select: { id: true, name: true, status: true, areaId: true } },
  volunteer: {
    select: {
      id: true,
      applicationId: true,
      volunteerNumber: true,
      person: { select: { firstName: true, lastName: true, phone: true } },
      department: { select: { id: true, code: true, name: true } },
      application: {
        select: {
          id: true,
          status: true,
          preferredBranch: { select: { id: true, name: true, areaId: true } },
        },
      },
    },
  },
  application: {
    select: {
      id: true,
      status: true,
      volunteer: { select: { id: true, applicationId: true } },
    },
  },
  reviews: {
    orderBy: { createdAt: "desc" as const },
    select: { action: true, reason: true, reviewerId: true, createdAt: true },
  },
} satisfies Prisma.VolunteerProjectRequestInclude;

const getAccess = async (actorId: string): Promise<UserAccessContext> => {
  const access = await loadAccessContext(actorId);
  if (!access) throw new AppError("User access is unavailable", 403);
  if (!hasPermission(access, PERMISSIONS.VOLUNTEER_READ)) {
    throw new AppError("You do not have permission to view project requests", 403);
  }
  return access;
};

const hasProjectScope = async (access: UserAccessContext, areaId: string) => {
  if (access.role === "SUPER_ADMIN" || access.areaIds.includes(areaId)) return true;
  return (await prisma.branch.findFirst({
    where: { areaId, id: { in: [...access.branchIds] } },
    select: { id: true },
  })) !== null;
};

const getProjectScopeAreaIds = async (access: UserAccessContext): Promise<string[] | null> => {
  if (access.role === "SUPER_ADMIN") return null;
  const branches = await prisma.branch.findMany({
    where: { id: { in: [...access.branchIds] } },
    select: { areaId: true },
  });
  return [...new Set([...access.areaIds, ...branches.map((branch) => branch.areaId)])];
};

const ensureWriteAccess = (access: UserAccessContext) => {
  if (!hasPermission(access, PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT)) {
    throw new AppError("You do not have permission to manage project requests", 403);
  }
};

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

const validateSupervisor = async (
  tx: Prisma.TransactionClient,
  supervisorId: string,
  branchId: string,
  areaId: string,
) => {
  const supervisor = await tx.user.findUnique({
    where: { id: supervisorId },
    select: {
      status: true,
      roleAssignments: { where: { revokedAt: null }, select: { role: { select: { code: true } } } },
      assignments: { where: { revokedAt: null }, select: { areaId: true, branchId: true } },
    },
  });
  const role = supervisor?.roleAssignments[0]?.role.code;
  if (!supervisor || supervisor.status !== "ACTIVE" || supervisor.roleAssignments.length !== 1 || role !== "FIELD_SUPERVISOR") {
    throw new AppError("Supervisor must be an active user with the FIELD_SUPERVISOR role", 400);
  }
  const supervisorAccess: UserAccessContext = {
    role,
    rolePermissions: [],
    areaIds: supervisor.assignments.flatMap((item) => item.areaId ? [item.areaId] : []),
    branchIds: supervisor.assignments.flatMap((item) => item.branchId ? [item.branchId] : []),
  };
  if (!hasScopeAccess(supervisorAccess, "BRANCH", branchId, areaId)) {
    throw new AppError("Supervisor is not assigned to the selected branch or area", 400);
  }
};

export const listProjectRequests = async (
  actorId: string,
  query: ListProjectRequestsQuery,
) => {
  const access = await getAccess(actorId);
  const areaIds = await getProjectScopeAreaIds(access);
  const where: Prisma.VolunteerProjectRequestWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(areaIds ? { project: { areaId: { in: areaIds } } } : {}),
  };
  const [records, total] = await prisma.$transaction([
    prisma.volunteerProjectRequest.findMany({
      where,
      include: requestInclude,
      orderBy: { requestedAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.volunteerProjectRequest.count({ where }),
  ]);
  return { requests: records, page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
};

export const getProjectRequest = async (actorId: string, requestId: string) => {
  const access = await getAccess(actorId);
  const request = await prisma.volunteerProjectRequest.findUnique({ where: { id: requestId }, include: requestInclude });
  if (!request || !(await hasProjectScope(access, request.project.areaId))) {
    throw new AppError("Project request not found", 404);
  }
  return request;
};

export const rejectProjectRequest = async (
  actorId: string,
  requestId: string,
  rejectionReason: string,
) => {
  const access = await getAccess(actorId);
  ensureWriteAccess(access);
  return prisma.$transaction(async (tx) => {
    const request = await tx.volunteerProjectRequest.findUnique({ where: { id: requestId }, include: { project: { select: { areaId: true } } } });
    if (!request || request.status !== "PENDING" || !(await hasProjectScope(access, request.project.areaId))) {
      throw new AppError("Pending project request not found", 404);
    }
    const updated = await tx.volunteerProjectRequest.update({
      where: { id: requestId },
      data: { status: "REJECTED", reviewedAt: new Date(), reviewedById: actorId, rejectionReason },
      include: requestInclude,
    });
    await tx.volunteerProjectRequestReview.create({ data: { requestId, reviewerId: actorId, action: "REJECTED", reason: rejectionReason } });
    return updated;
  });
};

export const approveProjectRequest = async (
  actorId: string,
  requestId: string,
  input: ApproveProjectRequestInput,
) => {
  const access = await getAccess(actorId);
  ensureWriteAccess(access);
  return prisma.$transaction(async (tx) => {
    const request = await tx.volunteerProjectRequest.findUnique({
      where: { id: requestId },
      include: {
        project: { select: { id: true, areaId: true, status: true } },
        volunteer: {
          select: {
            id: true,
            applicationId: true,
            application: { select: { id: true, status: true } },
          },
        },
        application: {
          select: {
            id: true,
            status: true,
            volunteer: { select: { id: true, applicationId: true } },
          },
        },
      },
    });
    if (!request || request.status !== "PENDING") throw new AppError("Pending project request not found", 404);
    if (
      request.volunteer.id !== request.volunteerId ||
      request.application.id !== request.applicationId ||
      request.volunteer.applicationId !== request.applicationId ||
      request.application.volunteer?.id !== request.volunteerId ||
      request.application.volunteer?.applicationId !== request.applicationId ||
      request.volunteer.application.id !== request.applicationId ||
      request.volunteer.application.status !== "REGISTERED" ||
      request.application.status !== "REGISTERED"
    ) {
      throw new AppError("Project request is not linked to a registered volunteer application", 409);
    }
    if (!(await hasProjectScope(access, request.project.areaId))) throw new AppError("Project request not found", 404);
    if (!canDeployVolunteers(request.project.status as ProjectStatus)) throw new AppError("Project must be approved before deployment", 409);

    const branch = await tx.branch.findUnique({ where: { id: input.branchId }, select: { id: true, areaId: true, status: true } });
    if (!branch) throw new AppError("Branch does not exist", 400);
    if (branch.status !== "ACTIVE") throw new AppError("Branch must be active", 409);
    if (branch.areaId !== request.project.areaId) throw new AppError("Branch must belong to the project area", 400);
    if (!hasScopeAccess(access, "BRANCH", branch.id, branch.areaId)) throw new AppError("You cannot access this branch", 403);

    if (input.healthFacilityId) {
      const facility = await tx.healthFacility.findUnique({ where: { id: input.healthFacilityId }, select: { branchId: true, status: true } });
      if (!facility) throw new AppError("Health facility does not exist", 400);
      if (facility.status !== "ACTIVE") throw new AppError("Health facility must be active", 409);
      if (facility.branchId !== branch.id) throw new AppError("Health facility must belong to the selected branch", 400);
    }
    await validateSupervisor(tx, input.supervisorId, branch.id, branch.areaId);

    const claimed = await tx.volunteerProjectRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: "APPROVED", reviewedAt: new Date(), reviewedById: actorId },
    });
    if (claimed.count !== 1) {
      throw new AppError("Project request has already been reviewed", 409);
    }

    const assignment = await tx.volunteerAssignment.create({
      data: {
        volunteerId: request.volunteerId,
        projectId: request.project.id,
        branchId: branch.id,
        healthFacilityId: input.healthFacilityId ?? null,
        supervisorId: input.supervisorId,
        startDate: toDate(input.startDate),
        endDate: input.endDate ? toDate(input.endDate) : null,
        status: "ACTIVE",
      },
    });
    if (request.project.status === "APPROVED") {
      await tx.project.update({ where: { id: request.project.id }, data: { status: getProjectStatusAfterDeployment(request.project.status as ProjectStatus) } });
    }
    await tx.volunteerProjectRequestReview.create({ data: { requestId, reviewerId: actorId, action: "APPROVED" } });
    const updated = await tx.volunteerProjectRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: requestInclude,
    });
    return { request: updated, assignment };
  });
};
