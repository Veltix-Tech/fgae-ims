import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { createApplicationPaymentToken } from "../../utils/applicationPaymentToken.js";
import type { CreateApplicationInput } from "./volunteers.schema.js";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

type SubmissionChannel = "PUBLIC" | "STAFF_ASSISTED";

type SubmitApplicationOptions = {
  channel: SubmissionChannel;
  submittedByUserId?: string;
};

const applicationInclude = {
  person: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      grandFatherName: true,
      gender: true,
      email: true,
      phone: true,
      dateOfBirth: true,
    },
  },

  preferredBranch: {
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
    },
  },

  preferredProject: {
    select: {
      id: true,
      name: true,
      status: true,
      areaId: true,
    },
  },

  department: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },

  applicationSkills: {
    include: {
      skill: true,
    },
  },

  applicationInterests: {
    include: {
      interest: true,
    },
  },
} satisfies Prisma.VolunteerApplicationInclude;

export const submitApplication = async (
  data: CreateApplicationInput,
  options: SubmitApplicationOptions,
) => {
  return prisma.$transaction(
    async (tx) => {
      const department = await tx.department.findFirst({
        where: { id: data.departmentId, isActive: true },
        select: { id: true },
      });
      if (!department) {
        throw new AppError(400, "Selected department does not exist or is inactive");
      }

      // 1. Check the preferred branch.
      const branch = await tx.branch.findFirst({
        where: {
          id: data.preferredBranchId,
          status: "ACTIVE",
        },
        select: {
          id: true,
        },
      });

      if (!branch) {
        throw new AppError(
          400,
          "Selected branch does not exist or is inactive",
        );
      }

      const project = data.projectId
        ? await tx.project.findFirst({
            where: {
              id: data.projectId,
              status: { in: ["APPROVED", "ACTIVE"] },
            },
            select: { id: true },
          })
        : null;
      if (data.projectId && !project) {
        throw new AppError(
          400,
          "Selected project does not exist or is not eligible for volunteer selection",
        );
      }

      // 2. Validate selected skills.
      if (data.skillIds.length > 0) {
        const skillCount = await tx.skill.count({
          where: {
            id: {
              in: data.skillIds,
            },
            isActive: true,
          },
        });

        if (skillCount !== data.skillIds.length) {
          throw new AppError(
            400,
            "One or more selected skills are invalid or inactive",
          );
        }
      }

      // 3. Validate selected interests.
      if (data.interestIds.length > 0) {
        const interestCount = await tx.interest.count({
          where: {
            id: {
              in: data.interestIds,
            },
            isActive: true,
          },
        });

        if (interestCount !== data.interestIds.length) {
          throw new AppError(
            400,
            "One or more selected interests are invalid or inactive",
          );
        }
      }

      // 4. Check whether this identity already exists.
      const existingPerson = await tx.person.findFirst({
        where: {
          OR: [
            {
              phone: data.phone,
            },
            { email: data.email },
          ],
        },
        select: {
          id: true,
        },
      });

      if (existingPerson) {
        throw new AppError(
          409,
          "A person with this phone number or email already exists",
        );
      }

      // 5. Create Person.
      const person = await tx.person.create({
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          grandFatherName: data.grandFatherName ?? null,
          gender: data.gender,
          email: data.email,
          phone: data.phone,
          dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`),
        },
      });

      // 6. Create application.
      const application = await tx.volunteerApplication.create({
        data: {
          personId: person.id,

          submissionChannel: options.channel,

          submittedByUserId:
            options.channel === "STAFF_ASSISTED"
              ? (options.submittedByUserId ?? null)
              : null,

          preferredBranchId: data.preferredBranchId,
          preferredProjectId: project?.id ?? null,
          departmentId: department.id,

          status: "AWAITING_PAYMENT",

          ...(data.availability !== undefined
            ? {
                availability: data.availability as Prisma.InputJsonValue,
              }
            : {}),

          applicationSkills: {
            create: data.skillIds.map((skillId) => ({
              skillId,
            })),
          },

          applicationInterests: {
            create: data.interestIds.map((interestId) => ({
              interestId,
            })),
          },
        },

        include: applicationInclude,
      });

      const paymentAccess = createApplicationPaymentToken();

      await tx.volunteerApplicationPaymentToken.create({
        data: {
          applicationId: application.id,
          tokenHash: paymentAccess.tokenHash,
          expiresAt: paymentAccess.expiresAt,
        },
      });

      return {
        application,
        paymentAccessToken: paymentAccess.token,
        paymentAccessTokenExpiresAt: paymentAccess.expiresAt,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};

export const getActiveDepartments = async () => {
  return prisma.department.findMany({
    where: {
      isActive: true,
    },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
    },
    orderBy: {
      name: "asc",
    },
  });
};

export const getVolunteerProjectOptions = async () => {
  return prisma.project.findMany({
    where: { status: { in: ["APPROVED", "ACTIVE"] } },
    select: { id: true, name: true, description: true, status: true, areaId: true },
    orderBy: { name: "asc" },
  });
};

// ==========================================
// ORGANIZATIONAL VISIBILITY
// ==========================================

const getAccessibleBranchIds = async (
  userId: string,
): Promise<string[] | null> => {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      status: "ACTIVE",
    },
    select: {
      roleAssignments: {
        where: { revokedAt: null },
        select: {
          role: {
            select: { code: true },
          },
        },
      },
    },
  });

  if (!user) {
    throw new AppError(403, "You do not have an active user account");
  }

  if (user.roleAssignments.some(({ role }) => role.code === "SUPER_ADMIN")) {
    return null;
  }

  const assignments = await prisma.organizationalAssignment.findMany({
    where: {
      userId,
      revokedAt: null,
    },
    select: {
      organizationId: true,
      areaId: true,
      branchId: true,
    },
  });

  if (assignments.length === 0) {
    throw new AppError(403, "You do not have an organizational assignment");
  }

  const branchIds = assignments.flatMap(({ branchId }) =>
    branchId ? [branchId] : [],
  );
  const areaIds = assignments.flatMap(({ branchId, areaId }) =>
    !branchId && areaId ? [areaId] : [],
  );
  const organizationIds = [
    ...new Set(
      assignments.flatMap(({ branchId, areaId, organizationId }) =>
        !branchId && !areaId ? [organizationId] : [],
      ),
    ),
  ];

  const branches = await prisma.branch.findMany({
    where: {
      OR: [
        ...(branchIds.length > 0 ? [{ id: { in: branchIds } }] : []),
        ...(areaIds.length > 0 ? [{ areaId: { in: areaIds } }] : []),
        ...(organizationIds.length > 0
          ? [{ area: { organizationId: { in: organizationIds } } }]
          : []),
      ],
    },
    select: { id: true },
  });

  return branches.map(({ id }) => id);
};

// ==========================================
// GET ALL APPLICATIONS
// ==========================================

export type GetApplicationsOptions = {
  page: number;
  limit: number;
  status?: "AWAITING_PAYMENT" | "REGISTERED" | "CANCELLED";
  search?: string;
};

export const getAllApplications = async (
  userId: string,
  options: GetApplicationsOptions,
) => {
  const branchIds = await getAccessibleBranchIds(userId);

  if (branchIds && branchIds.length === 0) {
    return {
      applications: [],
      total: 0,
      page: options.page,
      limit: options.limit,
      totalPages: 0,
    };
  }

  const where: Prisma.VolunteerApplicationWhereInput = {
    ...(branchIds
      ? {
          preferredBranchId: {
            in: branchIds,
          },
        }
      : {}),

    ...(options.status
      ? {
          status: options.status,
        }
      : {}),

    ...(options.search
      ? {
          person: {
            is: {
              OR: [
                {
                  firstName: {
                    contains: options.search,
                    mode: "insensitive",
                  },
                },
                {
                  lastName: {
                    contains: options.search,
                    mode: "insensitive",
                  },
                },
                {
                  phone: {
                    contains: options.search,
                  },
                },
                {
                  email: {
                    contains: options.search,
                    mode: "insensitive",
                  },
                },
              ],
            },
          },
        }
      : {}),
  };

  const skip = (options.page - 1) * options.limit;

  const [applications, total] = await prisma.$transaction([
    prisma.volunteerApplication.findMany({
      where,
      include: applicationInclude,
      orderBy: {
        submittedAt: "desc",
      },
      skip,
      take: options.limit,
    }),

    prisma.volunteerApplication.count({
      where,
    }),
  ]);

  return {
    applications,
    total,
    page: options.page,
    limit: options.limit,
    totalPages: Math.ceil(total / options.limit),
  };
};

// ==========================================
// GET APPLICATION BY ID
// ==========================================

export const getApplicationById = async (
  userId: string,
  applicationId: string,
) => {
  const branchIds = await getAccessibleBranchIds(userId);

  const application = await prisma.volunteerApplication.findFirst({
    where: {
      id: applicationId,

      ...(branchIds
        ? {
            preferredBranchId: {
              in: branchIds,
            },
          }
        : {}),
    },

    include: {
      ...applicationInclude,

      payments: {
        select: {
          id: true,
          amount: true,
          currency: true,
          status: true,
          createdAt: true,
          verifiedAt: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!application) {
    // Do not disclose whether an application exists outside the user's scope.
    throw new AppError(404, "Application not found");
  }

  return application;
};

// ==========================================
// STAFF BRANCH ACCESS
// ==========================================

export const canAccessBranch = async (
  userId: string,
  branchId: string,
): Promise<boolean> => {
  const branchIds = await getAccessibleBranchIds(userId);

  if (branchIds === null) {
    return true;
  }

  return branchIds.includes(branchId);
};
