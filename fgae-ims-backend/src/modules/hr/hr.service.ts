import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { loadAccessContext } from "../auth/accessService.js";
import { AppError } from "../../utils/AppError.js";

export const getHrDashboard = async (userId: string) => {
  const scope = await getHrBranchScope(userId);

  const branchIds = [...scope.branchIds];

  const projectWhere: Prisma.ProjectWhereInput = scope.isSuperAdmin
    ? {}
    : {
        OR: [
          {
            volunteerAssignments: {
              some: { branchId: { in: branchIds } },
            },
          },
          {
            createdBy: {
              is: {
                assignments: {
                  some: {
                    revokedAt: null,
                    branchId: { in: branchIds },
                  },
                },
              },
            },
          },
        ],
      };

  const volunteerWhere: Prisma.VolunteerWhereInput = scope.isSuperAdmin
    ? {}
    : {
        application: {
          is: {
            preferredBranchId: { in: branchIds },
          },
        },
      };

  const applicationWhere: Prisma.VolunteerApplicationWhereInput =
    scope.isSuperAdmin
      ? {}
      : {
          preferredBranchId: { in: branchIds },
        };

  const [staff, volunteers, applications, projects, allowances] =
    await Promise.all([
      prisma.user.count({
        where: {
          status: "ACTIVE",
          roleAssignments: {
            some: {
              revokedAt: null,
              role: { code: { not: "VOLUNTEER" } },
            },
          },
          ...(!scope.isSuperAdmin && {
            assignments: {
              some: {
                revokedAt: null,
                branchId: { in: branchIds },
              },
            },
          }),
        },
      }),
      prisma.volunteer.count({ where: volunteerWhere }),
      prisma.volunteerApplication.count({ where: applicationWhere }),
      prisma.project.count({ where: projectWhere }),
      prisma.allowanceRequest.count({
        where: scope.isSuperAdmin
          ? {}
          : {
              volunteer: {
                assignments: {
                  some: { branchId: { in: branchIds } },
                },
              },
            },
      }),
    ]);

  return {
    staff,
    volunteers,
    applications,
    projects,
    allowanceRequests: allowances,
  };
};

type PaginationOptions = {
  page: number;
  limit: number;
  search: string | undefined;
};

const getPagination = (
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
): PaginationOptions => {
  const page = Number(pageValue ?? 1);
  const limit = Number(limitValue ?? 20);

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new AppError("Invalid pagination parameters", 400);
  }

  const search =
    typeof searchValue === "string" ? searchValue.trim() : undefined;

  return {
    page,
    limit,
    search: search || undefined,
  };
};

const getHrBranchScope = async (userId: string) => {
  const context = await loadAccessContext(userId);

  if (!context) {
    throw new AppError("Access denied", 403);
  }

  if (context.role !== "HR_OFFICER" && context.role !== "SUPER_ADMIN") {
    throw new AppError("HR access denied", 403);
  }

  const scopedBranches =
    context.role === "SUPER_ADMIN"
      ? []
      : await prisma.branch.findMany({
          where: {
            OR: [
              ...(context.branchIds.length
                ? [{ id: { in: [...context.branchIds] } }]
                : []),
              ...(context.areaIds.length
                ? [{ areaId: { in: [...context.areaIds] } }]
                : []),
            ],
          },
          select: { id: true },
        });
  const branchIds =
    context.role === "SUPER_ADMIN"
      ? []
      : scopedBranches.map((branch) => branch.id);

  if (context.role === "HR_OFFICER" && branchIds.length === 0) {
    throw new AppError("No assigned organizational branch", 403);
  }

  return {
    isSuperAdmin: context.role === "SUPER_ADMIN",
    branchIds,
  };
};

export const getHrStaffMember = async (userId: string, staffId: string) => {
  const scope = await getHrBranchScope(userId);
  const staff = await prisma.user.findFirst({
    where: {
      id: staffId,
      status: { not: "INACTIVE" },
      roleAssignments: {
        some: { revokedAt: null, role: { is: { code: { not: "VOLUNTEER" } } } },
      },
      ...(!scope.isSuperAdmin && {
        assignments: {
          some: { revokedAt: null, branchId: { in: [...scope.branchIds] } },
        },
      }),
    },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      email: true,
      phone: true,
      status: true,
      createdAt: true,
      roleAssignments: {
        where: { revokedAt: null },
        select: { role: { select: { code: true, name: true } } },
      },
      assignments: {
        where: { revokedAt: null },
        select: {
          area: { select: { id: true, name: true, code: true } },
          branchId: true,
          branchIdRelation: { select: { id: true, name: true } },
          organizationId: true,
        },
      },
    },
  });
  if (!staff) throw new AppError("Staff member not found", 404);
  return staff;
};

// GET /hr/staff
export const getHrStaff = async (
  userId: string,
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
) => {
  const scope = await getHrBranchScope(userId);

  const pagination = getPagination(pageValue, limitValue, searchValue);

  const where: Prisma.UserWhereInput = {
    status: { not: "INACTIVE" },

    roleAssignments: {
      some: {
        revokedAt: null,
        role: {
          is: {
            code: { not: "VOLUNTEER" },
          },
        },
      },
    },

    ...(!scope.isSuperAdmin && {
      assignments: {
        some: {
          revokedAt: null,
          branchId: { in: [...scope.branchIds] },
        },
      },
    }),

    ...(pagination.search && {
      OR: [
        {
          firstName: {
            contains: pagination.search,
            mode: "insensitive",
          },
        },
        {
          lastName: {
            contains: pagination.search,
            mode: "insensitive",
          },
        },
        {
          email: {
            contains: pagination.search,
            mode: "insensitive",
          },
        },
        {
          phone: {
            contains: pagination.search,
          },
        },
      ],
    }),
  };

  const [total, staff] = await Promise.all([
    prisma.user.count({ where }),

    prisma.user.findMany({
      where,
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        firstName: true,
        middleName: true,
        lastName: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,

        roleAssignments: {
          where: { revokedAt: null },
          select: {
            role: {
              select: {
                code: true,
                name: true,
              },
            },
          },
        },

        assignments: {
          where: { revokedAt: null },
          select: {
            area: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
            branchId: true,
            branchIdRelation: { select: { id: true, name: true } },
            organizationId: true,
          },
        },
      },
    }),
  ]);

  return {
    items: staff,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    },
  };
};

// GET /hr/volunteers
export const getHrVolunteers = async (
  userId: string,
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
) => {
  const scope = await getHrBranchScope(userId);

  const pagination = getPagination(pageValue, limitValue, searchValue);

  const where: Prisma.VolunteerWhereInput = {
    ...(!scope.isSuperAdmin && {
      application: {
        is: {
          preferredBranchId: { in: [...scope.branchIds] },
        },
      },
    }),

    ...(pagination.search && {
      OR: [
        {
          volunteerNumber: {
            contains: pagination.search,
            mode: "insensitive",
          },
        },
        {
          person: {
            is: {
              firstName: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
        {
          person: {
            is: {
              lastName: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
        {
          person: {
            is: {
              email: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
      ],
    }),
  };

  const [total, volunteers] = await Promise.all([
    prisma.volunteer.count({ where }),

    prisma.volunteer.findMany({
      where,
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
      orderBy: { registeredAt: "desc" },

      select: {
        id: true,
        volunteerNumber: true,
        registeredAt: true,

        person: {
          select: {
            firstName: true,
            lastName: true,
            grandFatherName: true,
            gender: true,
            email: true,
            phone: true,
          },
        },

        department: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },

        application: {
          select: {
            status: true,
            preferredBranch: {
              select: {
                id: true,
                name: true,
                area: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    items: volunteers,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    },
  };
};

// GET /hr/applications
export const getHrApplications = async (
  userId: string,
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
) => {
  const scope = await getHrBranchScope(userId);

  const pagination = getPagination(pageValue, limitValue, searchValue);

  const where: Prisma.VolunteerApplicationWhereInput = {
    ...(!scope.isSuperAdmin && {
      preferredBranchId: {
        in: [...scope.branchIds],
      },
    }),

    ...(pagination.search && {
      OR: [
        {
          person: {
            is: {
              firstName: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
        {
          person: {
            is: {
              lastName: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
        {
          person: {
            is: {
              email: {
                contains: pagination.search,
                mode: "insensitive",
              },
            },
          },
        },
        {
          person: {
            is: {
              phone: {
                contains: pagination.search,
              },
            },
          },
        },
      ],
    }),
  };

  const [total, applications] = await Promise.all([
    prisma.volunteerApplication.count({ where }),

    prisma.volunteerApplication.findMany({
      where,
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
      orderBy: { submittedAt: "desc" },

      select: {
        id: true,
        status: true,
        submissionChannel: true,
        submittedAt: true,

        person: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },

        department: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },

        preferredBranch: {
          select: {
            id: true,
            name: true,
            area: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },

        volunteer: {
          select: {
            id: true,
            volunteerNumber: true,
          },
        },
      },
    }),
  ]);

  return {
    items: applications,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    },
  };
};

// GET /hr/projects
export const getHrProjects = async (
  userId: string,
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
) => {
  const scope = await getHrBranchScope(userId);

  const pagination = getPagination(pageValue, limitValue, searchValue);

  const projectWhere: Prisma.ProjectWhereInput = scope.isSuperAdmin
    ? {}
    : {
        OR: [
          {
            volunteerAssignments: {
              some: {
                branchId: { in: [...scope.branchIds] },
              },
            },
          },
          {
            createdBy: {
              is: {
                assignments: {
                  some: {
                    revokedAt: null,
                    branchId: { in: [...scope.branchIds] },
                  },
                },
              },
            },
          },
        ],
      };

  const where: Prisma.ProjectWhereInput = {
    ...projectWhere,
    ...(pagination.search && {
      name: {
        contains: pagination.search,
        mode: "insensitive",
      },
    }),
  };

  const [total, projects] = await Promise.all([
    prisma.project.count({ where }),

    prisma.project.findMany({
      where,
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
      orderBy: { createdAt: "desc" },

      select: {
        id: true,
        name: true,
        description: true,
        startDate: true,
        endDate: true,
        status: true,
        createdAt: true,

        area: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },

        programId: true,

        createdBy: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
    }),
  ]);

  return {
    items: projects,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    },
  };
};

export async function getHrFinanceOverview(userId: string) {
  const { isSuperAdmin, branchIds } = await getHrBranchScope(userId);

  const allowanceWhere: Prisma.AllowanceRequestWhereInput = isSuperAdmin
    ? {}
    : {
        volunteer: {
          assignments: {
            some: {
              branchId: { in: [...branchIds] },
            },
          },
        },
      };

  const allowances = await prisma.allowanceRequest.groupBy({
    by: ["currency", "status"],
    where: allowanceWhere,
    _sum: { amount: true },
    _count: { _all: true },
  });

  return {
    allowanceRequests: allowances.map((group) => ({
      currency: group.currency,
      status: group.status,
      totalAmount: group._sum.amount?.toString() ?? "0",
      count: group._count._all,
    })),
  };
}

export async function getHrAuditLogs(
  userId: string,
  pageValue?: number,
  limitValue?: number,
  searchValue?: string,
) {
  const { isSuperAdmin, branchIds } = await getHrBranchScope(userId);

  const { page, limit, search } = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

  const branchLogFilter: Prisma.AuditLogWhereInput = {
    OR: [
      {
        targetUserId: null,
        actor: {
          is: {
            assignments: {
              some: {
                revokedAt: null,
                branchId: { in: [...branchIds] },
              },
            },
          },
        },
      },
      {
        targetUser: {
          is: {
            assignments: {
              some: {
                revokedAt: null,
                branchId: { in: [...branchIds] },
              },
            },
          },
        },
      },
    ],
  };
  const searchFilter: Prisma.AuditLogWhereInput = search
    ? {
        OR: [
          {
            action: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            entityType: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            entityId: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            actor: {
              is: {
                firstName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            actor: {
              is: {
                lastName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            targetUser: {
              is: {
                firstName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            targetUser: {
              is: {
                lastName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
        ],
      }
    : {};

  const where: Prisma.AuditLogWhereInput = isSuperAdmin
    ? searchFilter
    : search
      ? { AND: [branchLogFilter, searchFilter] }
      : branchLogFilter;

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),

    prisma.auditLog.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        targetUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    }),
  ]);

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
