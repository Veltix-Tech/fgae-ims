import { Prisma } from "@prisma/client";

import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { loadAccessContext } from "../auth/accessService.js";
import type { PaymentListQuery } from "./payment.validation.js";

const getPaymentScope = async (userId: string) => {
  const context = await loadAccessContext(userId);

  if (!context) {
    throw new AppError("Access denied", 403);
  }

  if (context.role === "SUPER_ADMIN") {
    return {
      isSuperAdmin: true,
      areaIds: [] as string[],
      branchIds: [] as string[],
    };
  }

  const areaIds = [...context.areaIds];
  const branchIds = [...context.branchIds];

  if (areaIds.length === 0 && branchIds.length === 0) {
    throw new AppError(
      "No organizational area or branch is assigned to this account",
      403,
    );
  }

  return {
    isSuperAdmin: false,
    areaIds,
    branchIds,
  };
};

const buildPaymentWhere = (
  query: PaymentListQuery,
  scope: Awaited<ReturnType<typeof getPaymentScope>>,
): Prisma.PaymentWhereInput => {
  const where: Prisma.PaymentWhereInput = {};

  if (!scope.isSuperAdmin) {
    const branchConditions: Prisma.BranchWhereInput[] = [];

    if (scope.areaIds.length > 0) {
      branchConditions.push({
        areaId: { in: scope.areaIds },
      });
    }

    if (scope.branchIds.length > 0) {
      branchConditions.push({
        id: { in: scope.branchIds },
      });
    }

    where.application = {
      is: {
        preferredBranch: {
          is: {
            OR: branchConditions,
          },
        },
      },
    };
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.from || query.to) {
    where.createdAt = {
      ...(query.from ? { gte: new Date(query.from) } : {}),
      ...(query.to ? { lte: new Date(query.to) } : {}),
    };
  }

  if (query.search) {
    const search = query.search;

    where.AND = [
      {
        OR: [
          { paymentReference: { contains: search, mode: "insensitive" } },
          {
            transactionReference: {
              contains: search,
              mode: "insensitive",
            },
          },
          { applicantPhone: { contains: search } },
          {
            application: {
              is: {
                person: {
                  is: {
                    OR: [
                      { firstName: { contains: search, mode: "insensitive" } },
                      { lastName: { contains: search, mode: "insensitive" } },
                      { email: { contains: search, mode: "insensitive" } },
                      { phone: { contains: search } },
                    ],
                  },
                },
              },
            },
          },
        ],
      },
    ];
  }

  return where;
};

const paymentSelect = {
  id: true,
  applicationId: true,
  amount: true,
  currency: true,
  status: true,
  transactionReference: true,
  paymentReference: true,
  applicantPhone: true,
  failureReason: true,
  createdAt: true,
  expiresAt: true,
  verifiedAt: true,
  application: {
    select: {
      id: true,
      status: true,
      submittedAt: true,
      person: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
      preferredBranch: {
        select: {
          id: true,
          name: true,
          areaId: true,
        },
      },
    },
  },
} satisfies Prisma.PaymentSelect;

export const listRegistrationPayments = async (
  userId: string,
  query: PaymentListQuery,
) => {
  const scope = await getPaymentScope(userId);
  const where = buildPaymentWhere(query, scope);

  const skip = (query.page - 1) * query.limit;

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      select: paymentSelect,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),

    prisma.payment.count({ where }),
  ]);

  return {
    items: payments.map((payment) => ({
      ...payment,
      amount: payment.amount.toNumber(),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getRegistrationPaymentById = async (
  userId: string,
  paymentId: string,
) => {
  const scope = await getPaymentScope(userId);

  const where = buildPaymentWhere(
    {
      page: 1,
      limit: 1,
    },
    scope,
  );

  const payment = await prisma.payment.findFirst({
    where: {
      AND: [{ id: paymentId }, where],
    },
    select: paymentSelect,
  });

  if (!payment) {
    throw new AppError("Registration payment not found", 404);
  }

  return {
    ...payment,
    amount: payment.amount.toNumber(),
  };
};

export const getRegistrationPaymentDashboard = async (userId: string) => {
  const scope = await getPaymentScope(userId);

  const where: Prisma.PaymentWhereInput = {};

  if (!scope.isSuperAdmin) {
    const branchConditions: Prisma.BranchWhereInput[] = [];

    if (scope.areaIds.length > 0) {
      branchConditions.push({ areaId: { in: scope.areaIds } });
    }

    if (scope.branchIds.length > 0) {
      branchConditions.push({ id: { in: scope.branchIds } });
    }

    where.application = {
      is: {
        preferredBranch: {
          is: { OR: branchConditions },
        },
      },
    };
  }

  const groups = await prisma.payment.groupBy({
    by: ["status", "currency"],
    where,
    _count: { _all: true },
    _sum: { amount: true },
  });

  return groups.map((group) => ({
    status: group.status,
    currency: group.currency,
    count: group._count._all,
    amount: group._sum.amount?.toNumber() ?? 0,
  }));
};
