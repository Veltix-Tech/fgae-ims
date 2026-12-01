
import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { loadAccessContext } from "../auth/accessService.js";
import { AppError } from "../../utils/AppError.js";

export const getHrDashboard = async (userId: string) => {
  const context = await loadAccessContext(userId);

  if (!context) {
    throw new AppError("Access denied", 403);
  }

  if (
    context.role !== "HR_OFFICER" &&
    context.role !== "SUPER_ADMIN"
  ) {
    throw new AppError("HR dashboard access denied", 403);
  }

  const isSuperAdmin = context.role === "SUPER_ADMIN";

  // Convert readonly IDs into a mutable array for Prisma.
  const areaIds = [...context.areaIds];

  if (!isSuperAdmin && areaIds.length === 0) {
    throw new AppError(
      "No organizational area is assigned to this account",
      403,
    );
  }

  const projectWhere: Prisma.ProjectWhereInput = isSuperAdmin
    ? {}
    : {
        areaId: {
          in: areaIds,
        },
      };

  const volunteerWhere: Prisma.VolunteerWhereInput = isSuperAdmin
    ? {}
    : {
        application: {
          is: {
            preferredBranch: {
              is: {
                areaId: {
                  in: areaIds,
                },
              },
            },
          },
        },
      };

  const applicationWhere: Prisma.VolunteerApplicationWhereInput =
    isSuperAdmin
      ? {}
      : {
          preferredBranch: {
            is: {
              areaId: {
                in: areaIds,
              },
            },
          },
        };

  const [
    staff,
    volunteers,
    applications,
    projects,
    budgets,
    allowances,
  ] = await Promise.all([
    prisma.user.count({
      where: {
        status: "ACTIVE",
        roleAssignments: {
          some: {
            revokedAt: null,
            role: {
              code: {
                not: "VOLUNTEER",
              },
            },
          },
        },
        ...(isSuperAdmin
          ? {}
          : {
              assignments: {
                some: {
                  revokedAt: null,
                  areaId: {
                    in: areaIds,
                  },
                },
              },
            }),
      },
    }),

    prisma.volunteer.count({
      where: volunteerWhere,
    }),

    prisma.volunteerApplication.count({
      where: applicationWhere,
    }),

    prisma.project.count({
      where: projectWhere,
    }),

    prisma.projectBudgetAllocation.count({
      where: isSuperAdmin
        ? {}
        : {
            project: {
              is: projectWhere,
            },
          },
    }),

    prisma.allowanceRequest.count({
      where: isSuperAdmin
        ? {}
        : {
            project: {
              is: projectWhere,
            },
          },
    }),
  ]);

  return {
    staff,
    volunteers,
    applications,
    projects,
    budgetAllocations: budgets,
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
    typeof searchValue === "string"
      ? searchValue.trim()
      : undefined;

  return {
    page,
    limit,
    search: search || undefined,
  };
};

const getHrAreaScope = async (userId: string) => {
  const context = await loadAccessContext(userId);

  if (!context) {
    throw new AppError("Access denied", 403);
  }

  if (
    context.role !== "HR_OFFICER" &&
    context.role !== "SUPER_ADMIN"
  ) {
    throw new AppError("HR access denied", 403);
  }

  if (
    context.role === "HR_OFFICER" &&
    context.areaIds.length === 0
  ) {
    throw new AppError("No assigned organizational area", 403);
  }

  return {
    isSuperAdmin: context.role === "SUPER_ADMIN",
    areaIds: context.areaIds,
  };
};

// GET /hr/staff
export const getHrStaff = async (
  userId: string,
  pageValue: unknown,
  limitValue: unknown,
  searchValue: unknown,
) => {
  const scope = await getHrAreaScope(userId);

  const pagination = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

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
          areaId: { in: [...scope.areaIds] },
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
  const scope = await getHrAreaScope(userId);

  const pagination = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

    const where: Prisma.VolunteerWhereInput = {
    ...(!scope.isSuperAdmin && {
      application: {
        is: {
          preferredBranch: {
            is: {
              areaId: { in: [...scope.areaIds] },
            },
          },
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
  const scope = await getHrAreaScope(userId);

  const pagination = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

  const where: Prisma.VolunteerApplicationWhereInput = {
  ...(!scope.isSuperAdmin && {
    preferredBranch: {
      is: {
        areaId: {
          in: [...scope.areaIds],
        },
      },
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
  const scope = await getHrAreaScope(userId);

  const pagination = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

  const where: Prisma.ProjectWhereInput = {
  ...(!scope.isSuperAdmin && {
    areaId: {
      in: [...scope.areaIds],
    },
  }),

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

        budgetAllocations: {
          select: {
            id: true,
            budgetCode: true,
            amount: true,
            currency: true,
            status: true,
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
  const { isSuperAdmin, areaIds } = await getHrAreaScope(userId);

  const ids = [...areaIds];

  const budgetWhere: Prisma.ProjectBudgetAllocationWhereInput =
    isSuperAdmin
      ? {}
      : {
          project: {
            is: {
              areaId: { in: ids },
            },
          },
        };

  const allowanceWhere: Prisma.AllowanceRequestWhereInput =
    isSuperAdmin
      ? {}
      : {
          project: {
            is: {
              areaId: { in: ids },
            },
          },
        };

  const disbursementWhere: Prisma.AllowanceDisbursementWhereInput =
    isSuperAdmin
      ? {}
      : {
          allowanceRequest: {
            is: {
              project: {
                is: {
                  areaId: { in: ids },
                },
              },
            },
          },
        };

  const [budgets, allowances, disbursements] = await Promise.all([
    prisma.projectBudgetAllocation.groupBy({
      by: ["currency", "status"],
      where: budgetWhere,
      _sum: { amount: true },
      _count: { _all: true },
    }),

    prisma.allowanceRequest.groupBy({
      by: ["currency", "status"],
      where: allowanceWhere,
      _sum: { amount: true },
      _count: { _all: true },
    }),

    prisma.allowanceDisbursement.findMany({
      where: disbursementWhere,
      select: {
        amount: true,
        status: true,
        allowanceRequest: {
          select: {
            currency: true,
          },
        },
      },
    }),
  ]);

  const formatGroups = (
    groups: Array<{
      currency: string;
      status: string;
      _sum: { amount?: Prisma.Decimal | null } | null;
      _count: { _all: number };
    }>,
  ) =>
    groups.map((group) => ({
      currency: group.currency,
      status: group.status,
      totalAmount: group._sum?.amount?.toString() ?? "0",
      count: group._count._all,
    }));

  const disbursementGroups = new Map<
    string,
    {
      currency: string;
      status: string;
      totalAmount: Prisma.Decimal;
      count: number;
    }
  >();

  for (const item of disbursements) {
    const currency = item.allowanceRequest.currency;
    const key = `${currency}:${item.status}`;

    const existing = disbursementGroups.get(key);

    if (existing) {
      existing.totalAmount = existing.totalAmount.plus(item.amount);
      existing.count += 1;
    } else {
      disbursementGroups.set(key, {
        currency,
        status: item.status,
        totalAmount: new Prisma.Decimal(item.amount),
        count: 1,
      });
    }
  }

  return {
    budgets: formatGroups(budgets),
    allowanceRequests: formatGroups(allowances),
    disbursements: Array.from(disbursementGroups.values()).map(
      (group) => ({
        currency: group.currency,
        status: group.status,
        totalAmount: group.totalAmount.toString(),
        count: group.count,
      }),
    ),
  };
}



export async function getHrAuditLogs(
  userId: string,
  pageValue?: number,
  limitValue?: number,
  searchValue?: string,
) {
  const { isSuperAdmin, areaIds } = await getHrAreaScope(userId);

  const { page, limit, search } = getPagination(
    pageValue,
    limitValue,
    searchValue,
  );

  const ids = [...areaIds];

  
const areaLogFilter: Prisma.AuditLogWhereInput = {
  OR: [
    {
      targetUserId: null,
      actor: {
        is: {
          assignments: {
            some: {
              revokedAt: null,
              areaId: { in: [...areaIds] },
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
              areaId: { in: [...areaIds] },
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
      ? { AND: [areaLogFilter, searchFilter] }
      : areaLogFilter;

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
