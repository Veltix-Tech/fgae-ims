import { Prisma, type AssignmentStatus } from "@prisma/client";

import prisma from "../../../config/db.js";
import { AppError } from "../../../utils/AppError.js";
import {
  hasPermission,
  hasScopeAccess,
  type UserAccessContext,
} from "../../auth/accessPolicy.js";
import { loadAccessContext } from "../../auth/accessService.js";
import { PERMISSIONS } from "../../auth/permissions.js";

/**
 * The profile read model deliberately contains no credentials or activation
 * tokens.  In particular, it is safe to use for volunteer and manager portal
 * responses.  Credential handover belongs to the HR integration contract.
 */
const baseProfileSelect = {
  id: true,
  volunteerNumber: true,
  registeredAt: true,
  person: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      grandFatherName: true,
      gender: true,
      phone: true,
    },
  },
  department: {
    select: { id: true, code: true, name: true },
  },
  application: {
    select: {
      id: true,
      status: true,
      submissionChannel: true,
      submittedAt: true,
      preferredBranch: {
        select: { id: true, code: true, name: true, areaId: true },
      },
      preferredProject: {
        select: { id: true, name: true, status: true, areaId: true },
      },
    },
  },
  projectRequests: {
    orderBy: { requestedAt: "desc" as const },
    select: {
      id: true,
      status: true,
      requestedAt: true,
      reviewedAt: true,
      rejectionReason: true,
      project: { select: { id: true, name: true, status: true, areaId: true } },
      reviews: {
        orderBy: { createdAt: "desc" as const },
        select: {
          action: true,
          reason: true,
          reviewerId: true,
          createdAt: true,
        },
      },
    },
  },
  assignments: {
    where: { status: "ACTIVE" as AssignmentStatus },
    orderBy: { startDate: "desc" as const },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      status: true,
      project: { select: { id: true, name: true, status: true, areaId: true } },
      branch: { select: { id: true, code: true, name: true, areaId: true } },
      supervisor: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
  },
} satisfies Prisma.VolunteerSelect;

const selfProfileSelect = {
  ...baseProfileSelect,
  person: {
    select: {
      ...baseProfileSelect.person.select,
      email: true,
      dateOfBirth: true,
    },
  },
  allowanceRequests: {
    orderBy: { submittedAt: "desc" as const },
    select: {
      id: true,
      amount: true,
      currency: true,
      reason: true,
      status: true,
      submittedAt: true,
      updatedAt: true,
      reviews: {
        orderBy: { createdAt: "desc" as const },
        take: 1,
        select: {
          stage: true,
          action: true,
          reason: true,
          createdAt: true,
        },
      },
    },
  },
} satisfies Prisma.VolunteerSelect;

export type VolunteerProfile = Prisma.VolunteerGetPayload<{
  select: typeof selfProfileSelect;
}>;

export type ManagerVolunteerProfile = Prisma.VolunteerGetPayload<{
  select: typeof baseProfileSelect;
}>;

export type VolunteerProfileListOptions = {
  page?: number;
  limit?: number;
  search?: string;
  departmentId?: string;
  projectId?: string;
  unassignedOnly?: boolean;
};

const getActorContext = async (actorId: string): Promise<UserAccessContext> => {
  const context = await loadAccessContext(actorId);
  if (!context) {
    throw new AppError("User access is unavailable", 403);
  }
  return context;
};

const requireVolunteerRead = (context: UserAccessContext): void => {
  if (!hasPermission(context, PERMISSIONS.VOLUNTEER_READ)) {
    throw new AppError(
      "You do not have permission to view volunteer profiles",
      403,
    );
  }
};

const getScopedBranchIds = async (
  context: UserAccessContext,
): Promise<string[] | null> => {
  if (context.role === "SUPER_ADMIN") return null;

  const branches = await prisma.branch.findMany({
    where:
      context.branchIds.length === 0 && context.areaIds.length === 0
        ? { id: { in: [] } }
        : {
            OR: [
              ...(context.branchIds.length > 0
                ? [{ id: { in: [...context.branchIds] } }]
                : []),
              ...(context.areaIds.length > 0
                ? [{ areaId: { in: [...context.areaIds] } }]
                : []),
            ],
          },
    select: { id: true },
  });
  return branches.map(({ id }) => id);
};

const profileWhereForScope = (
  context: UserAccessContext,
  branchIds: string[] | null,
): Prisma.VolunteerWhereInput => {
  if (context.role === "SUPER_ADMIN") return {};
  if (!branchIds || branchIds.length === 0) {
    return { id: { in: [] } };
  }
  return { application: { preferredBranchId: { in: branchIds } } };
};

const assertVolunteerInScope = async (
  context: UserAccessContext,
  volunteerId: string,
): Promise<void> => {
  if (context.role === "SUPER_ADMIN") return;

  const volunteer = await prisma.volunteer.findUnique({
    where: { id: volunteerId },
    select: {
      application: {
        select: {
          preferredBranch: { select: { id: true, areaId: true } },
        },
      },
      assignments: {
        where: { status: "ACTIVE" },
        select: {
          branch: { select: { id: true, areaId: true } },
        },
      },
    },
  });
  if (!volunteer?.application?.preferredBranch) {
    throw new AppError("Volunteer profile not found", 404);
  }

  const registrationBranchInScope = hasScopeAccess(
    context,
    "BRANCH",
    volunteer.application.preferredBranch.id,
    volunteer.application.preferredBranch.areaId,
  );
  const activeAssignmentInScope = volunteer.assignments.some(({ branch }) =>
    Boolean(
      branch && hasScopeAccess(context, "BRANCH", branch.id, branch.areaId),
    ),
  );

  if (!registrationBranchInScope && !activeAssignmentInScope) {
    throw new AppError("Volunteer profile not found", 404);
  }
};

/** Get the authenticated volunteer's own profile, including current work. */
export const getMyVolunteerProfile = async (
  userId: string,
): Promise<VolunteerProfile> => {
  const profile = await prisma.volunteer.findFirst({
    where: { person: { user: { id: userId, status: "ACTIVE" } } },
    select: {
      ...selfProfileSelect,
      allowanceRequests: {
        ...selfProfileSelect.allowanceRequests,
        where: { requestedById: userId },
      },
    },
  });
  if (!profile) {
    throw new AppError("Volunteer profile not found", 404);
  }
  return profile;
};

/** Get one manager-visible profile after applying organizational scope. */
export const getVolunteerProfile = async (
  actorId: string,
  volunteerId: string,
): Promise<ManagerVolunteerProfile> => {
  const context = await getActorContext(actorId);
  requireVolunteerRead(context);
  await assertVolunteerInScope(context, volunteerId);

  const profile = await prisma.volunteer.findUnique({
    where: { id: volunteerId },
    select: baseProfileSelect,
  });
  if (!profile) throw new AppError("Volunteer profile not found", 404);
  return profile;
};

/**
 * List registered volunteers.  `unassignedOnly` is based on actual active
 * deployments, so a registration-time project choice can never be mistaken
 * for an assignment.
 */
export const listVolunteerProfiles = async (
  actorId: string,
  options: VolunteerProfileListOptions = {},
) => {
  const context = await getActorContext(actorId);
  requireVolunteerRead(context);

  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 25));

  if (options.projectId && options.unassignedOnly) {
    throw new AppError(
      "projectId and unassignedOnly are mutually exclusive filters",
      400,
    );
  }

  const branchIds = await getScopedBranchIds(context);
  const scope = profileWhereForScope(context, branchIds);
  const search = options.search?.trim();

  const where: Prisma.VolunteerWhereInput = {
    ...scope,
    ...(options.departmentId ? { departmentId: options.departmentId } : {}),
    ...(options.projectId
      ? {
          assignments: {
            some: { projectId: options.projectId, status: "ACTIVE" },
          },
        }
      : {}),
    ...(options.unassignedOnly
      ? { assignments: { none: { status: "ACTIVE" } } }
      : {}),
    ...(search
      ? {
          person: {
            is: {
              OR: [
                { firstName: { contains: search, mode: "insensitive" } },
                { lastName: { contains: search, mode: "insensitive" } },
                { phone: { contains: search } },
                { email: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        }
      : {}),
  };

  const [profiles, total] = await prisma.$transaction([
    prisma.volunteer.findMany({
      where,
      select: baseProfileSelect,
      orderBy: { registeredAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.volunteer.count({ where }),
  ]);

  return { profiles, page, limit, total, totalPages: Math.ceil(total / limit) };
};

/** List active deployments for a project, scoped to the requesting manager. */
export const listProjectVolunteers = async (
  actorId: string,
  projectId: string,
) => {
  const context = await getActorContext(actorId);
  requireVolunteerRead(context);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { areaId: true },
  });
  if (!project) throw new AppError("Project not found", 404);
  if (
    context.role !== "SUPER_ADMIN" &&
    !hasScopeAccess(context, "AREA", project.areaId)
  ) {
    throw new AppError("You cannot access this project", 404);
  }

  return prisma.volunteerAssignment.findMany({
    where: { projectId, status: "ACTIVE" },
    orderBy: { startDate: "asc" },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      volunteer: { select: baseProfileSelect },
    },
  });
};

/**
 * Allowance requests are intentionally exposed through a separate self-only
 * query.  The current schema links requests to volunteers, but has no
 * projectId on AllowanceRequest; project-scoped manager review remains the
 * Finance workflow's responsibility.
 */
export const getMyAllowanceRequests = async (userId: string) => {
  const volunteer = await prisma.volunteer.findFirst({
    where: { person: { user: { id: userId, status: "ACTIVE" } } },
    select: { id: true },
  });
  if (!volunteer) throw new AppError("Volunteer profile not found", 404);

  return prisma.allowanceRequest.findMany({
    where: { volunteerId: volunteer.id, requestedById: userId },
    orderBy: { submittedAt: "desc" },
    select: {
      id: true,
      amount: true,
      currency: true,
      reason: true,
      status: true,
      submittedAt: true,
      updatedAt: true,
      reviews: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { stage: true, action: true, reason: true, createdAt: true },
      },
    },
  });
};
