import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { loadAccessContext } from "../auth/accessService.js";

export type AuditLogListQuery = {
  actorId?: string | undefined;
  action?: string | undefined;
  entity?: string | undefined;
  entityId?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  requestId?: string | undefined;
  httpMethod?: string | undefined;
  page: number;
  limit: number;
  sort: "asc" | "desc";
};

const metadataPathFilter = (
  path: string[],
  value: string,
): Prisma.JsonFilter =>
  ({
    path,
    equals: value,
  }) as Prisma.JsonFilter;

const getScopeWhere = async (
  userId: string,
): Promise<Prisma.AuditLogWhereInput> => {
  const context = await loadAccessContext(userId);
  if (!context) throw new AppError("User access is unavailable", 403);
  if (context.role === "SUPER_ADMIN") return {};

  if (context.role === "AREA_MANAGER" && context.areaIds.length > 0) {
    return {
      OR: context.areaIds.map((areaId) => ({
        metadata: metadataPathFilter(["scope", "areaId"], areaId),
      })),
    };
  }

  if (
    (context.role === "BRANCH_MANAGER" ||
      context.role === "VOLUNTEER_MANAGER") &&
    context.branchIds.length > 0
  ) {
    return {
      OR: context.branchIds.map((branchId) => ({
        metadata: metadataPathFilter(["scope", "branchId"], branchId),
      })),
    };
  }

  return { id: { in: [] } };
};

export const getAuditLogs = async (
  userId: string,
  query: AuditLogListQuery,
) => {
  const scopeWhere = await getScopeWhere(userId);
  const and: Prisma.AuditLogWhereInput[] = [scopeWhere];

  if (query.actorId) and.push({ actorId: query.actorId });
  if (query.action) and.push({ action: query.action });
  if (query.entity) and.push({ entityType: query.entity });
  if (query.entityId) and.push({ entityId: query.entityId });
  if (query.startDate || query.endDate) {
    and.push({
      createdAt: {
        ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
        ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
      },
    });
  }
  if (query.requestId) {
    and.push({
      metadata: metadataPathFilter(["requestId"], query.requestId),
    });
  }
  if (query.httpMethod) {
    and.push({
      metadata: metadataPathFilter(["httpMethod"], query.httpMethod),
    });
  }

  const where: Prisma.AuditLogWhereInput =
    and.length === 1 ? and[0] ?? {} : { AND: and };

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            firstName: true,
            middleName: true,
            lastName: true,
            status: true,
          },
        },
        targetUser: {
          select: {
            id: true,
            email: true,
            firstName: true,
            middleName: true,
            lastName: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: query.sort },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    logs,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getAuditLogById = async (userId: string, auditLogId: string) => {
  const scopeWhere = await getScopeWhere(userId);
  const log = await prisma.auditLog.findFirst({
    where: {
      id: auditLogId,
      AND: [scopeWhere],
    },
    include: {
      actor: {
        select: {
          id: true,
          email: true,
          firstName: true,
          middleName: true,
          lastName: true,
          status: true,
        },
      },
      targetUser: {
        select: {
          id: true,
          email: true,
          firstName: true,
          middleName: true,
          lastName: true,
          status: true,
        },
      },
    },
  });

  if (!log) throw new AppError("Audit log not found", 404);
  return log;
};
