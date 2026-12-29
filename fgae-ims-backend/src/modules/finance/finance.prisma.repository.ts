import {
  AllowanceStatus as DbAllowanceStatus,
  AssignmentStatus,
  Prisma,
  ReviewAction,
  ReviewStage,
} from "@prisma/client";
import type { PrismaClient } from "@prisma/client";

import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { loadAccessContext } from "../auth/accessService.js";
import {
  hasScopeAccess,
  type UserAccessContext,
} from "../auth/accessPolicy.js";
import type {
  AllowanceRepository,
  AllowanceRequest,
  AllowanceStatus,
  CreateAllowanceInput,
} from "./finance.types.js";

const includeAllowance = {
  volunteer: {
    include: {
      application: {
        include: {
          preferredBranch: true,
        },
      },
    },
  },
  reviews: {
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.AllowanceRequestInclude;

type DbAllowance = Prisma.AllowanceRequestGetPayload<{
  include: typeof includeAllowance;
}>;

type DbClient = PrismaClient | Prisma.TransactionClient;

const APP_DATABASE_STATUSES: DbAllowanceStatus[] = [
  DbAllowanceStatus.SUBMITTED,
  DbAllowanceStatus.SUPERVISOR_REJECTED,
  DbAllowanceStatus.FORWARDED_TO_FINANCE,
  DbAllowanceStatus.FINANCE_APPROVED,
  DbAllowanceStatus.FINANCE_REJECTED,
];

const toAppStatus = (status: DbAllowanceStatus): AllowanceStatus | null => {
  switch (status) {
    case DbAllowanceStatus.SUBMITTED:
    case DbAllowanceStatus.SUPERVISOR_REJECTED:
    case DbAllowanceStatus.FORWARDED_TO_FINANCE:
    case DbAllowanceStatus.FINANCE_APPROVED:
    case DbAllowanceStatus.FINANCE_REJECTED:
      return status;
    default:
      return null;
  }
};

const mapAllowance = (record: DbAllowance): AllowanceRequest | null => {
  const status = toAppStatus(record.status);

  // Legacy transfer states are deliberately not exposed by this workflow.
  if (!status) return null;

  const latestReview = record.reviews[0];

  return {
    id: record.id,
    volunteerId: record.volunteerId,
    volunteerAssignmentId: record.volunteerAssignmentId,
    amount: Number(record.amount),
    currency: record.currency,
    reason: record.reason,
    status,
    submittedAt: record.submittedAt,
    reviewedById: latestReview?.reviewerId ?? null,
    rejectionReason:
      latestReview?.action === ReviewAction.REJECTED
        ? latestReview.reason
        : null,
  };
};

const hasBranchScope = (
  access: UserAccessContext,
  branch: { id: string; areaId: string } | null | undefined,
): boolean => {
  if (!branch) return false;

  return hasScopeAccess(access, "BRANCH", branch.id, branch.areaId);
};

const getAccess = (actorId: string) => loadAccessContext(actorId);

const getRecord = (client: DbClient, id: string) =>
  client.allowanceRequest.findUnique({
    where: { id },
    include: includeAllowance,
  });

const canReview = async (
  client: DbClient,
  actorId: string,
  record: DbAllowance,
  access: UserAccessContext | null,
  expectedStatus?: AllowanceStatus,
): Promise<boolean> => {
  if (!access) return false;

  if (access.role === "SUPER_ADMIN") return true;

  // Supervisor-stage transitions require a Field Supervisor.
  if (expectedStatus === "SUBMITTED" && access.role !== "FIELD_SUPERVISOR") {
    return false;
  }

  // Finance-stage transitions require a Finance Officer.
  if (
    expectedStatus === "FORWARDED_TO_FINANCE" &&
    access.role !== "FINANCE_OFFICER"
  ) {
    return false;
  }

  if (access.role === "FINANCE_OFFICER") {
    return hasBranchScope(
      access,
      record.volunteer.application?.preferredBranch,
    );
  }

  if (access.role === "FIELD_SUPERVISOR") {
    const assignment = await client.volunteerAssignment.findFirst({
      where: {
        volunteerId: record.volunteerId,
        supervisorId: actorId,
        status: AssignmentStatus.ACTIVE,
      },
      select: {
        branch: {
          select: {
            id: true,
            areaId: true,
          },
        },
      },
    });

    return assignment !== null && hasBranchScope(access, assignment.branch);
  }

  return false;
};

const repository: AllowanceRepository = {
  async create(input: CreateAllowanceInput & { requestedById: string }) {
    const user = await prisma.user.findUnique({
      where: { id: input.requestedById },
      select: {
        personId: true,
        roleAssignments: {
          where: { revokedAt: null },
          select: { role: { select: { code: true } } },
        },
      },
    });

    if (!user?.personId) {
      throw new Error("Your account is not linked to a volunteer profile.");
    }

    const volunteer = await prisma.volunteer.findUnique({
      where: { personId: user.personId },
      select: { id: true },
    });

    if (!volunteer) {
      throw new Error("Volunteer profile not found.");
    }

    if (!input.volunteerAssignmentId) {
      const isVolunteer = user.roleAssignments.some(
        ({ role }) => role.code === "VOLUNTEER",
      );
      if (isVolunteer) {
        throw new AppError(
          "An active volunteer assignment is required for an allowance request.",
          400,
        );
      }
    }

    let assignmentId: string | null = null;
    if (input.volunteerAssignmentId) {
      const assignment = await prisma.volunteerAssignment.findFirst({
        where: {
          id: input.volunteerAssignmentId,
          volunteerId: volunteer.id,
          status: AssignmentStatus.ACTIVE,
        },
        select: { id: true, startDate: true, endDate: true },
      });
      const currentDate = new Date(
        `${new Intl.DateTimeFormat("en-CA", {
          timeZone: "Africa/Addis_Ababa",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date())}T00:00:00.000Z`,
      );
      if (
        !assignment ||
        assignment.startDate > currentDate ||
        (assignment.endDate !== null && assignment.endDate < currentDate)
      ) {
        throw new AppError(
          "The selected volunteer assignment is not currently eligible.",
          400,
        );
      }
      assignmentId = assignment.id;
    }

    const created = await prisma.allowanceRequest.create({
      data: {
        volunteerId: volunteer.id,
        requestedById: input.requestedById,
        ...(assignmentId ? { volunteerAssignmentId: assignmentId } : {}),
        amount: input.amount,
        currency: input.currency,
        reason: input.reason,
      },
      include: includeAllowance,
    });

    const mapped = mapAllowance(created);

    if (!mapped) {
      throw new Error("Created allowance has an unsupported status.");
    }

    return mapped;
  },

  async findById(id) {
    const record = await getRecord(prisma, id);

    return record ? mapAllowance(record) : null;
  },

  async canAccessAllowance(actorId, allowanceId) {
    const [access, record] = await Promise.all([
      getAccess(actorId),
      getRecord(prisma, allowanceId),
    ]);

    if (!access || !record) return false;

    if (access.role === "SUPER_ADMIN") return true;

    if (access.role === "VOLUNTEER" && record.requestedById === actorId) {
      return true;
    }

    return canReview(prisma, actorId, record, access);
  },

  async listForwardedForFinance(actorId) {
    const access = await getAccess(actorId);

    if (!access || !["FINANCE_OFFICER", "SUPER_ADMIN"].includes(access.role)) {
      return [];
    }

    const records = await prisma.allowanceRequest.findMany({
      where: {
        status: DbAllowanceStatus.FORWARDED_TO_FINANCE,
      },
      include: includeAllowance,
      orderBy: { submittedAt: "desc" },
    });

    return records
      .filter(
        (record) =>
          access.role === "SUPER_ADMIN" ||
          hasBranchScope(access, record.volunteer.application?.preferredBranch),
      )
      .map(mapAllowance)
      .filter((record): record is AllowanceRequest => record !== null);
  },

  async listSubmittedForSupervisor(actorId) {
    const access = await getAccess(actorId);

    if (!access || !["FIELD_SUPERVISOR", "SUPER_ADMIN"].includes(access.role)) {
      return [];
    }

    const records = await prisma.allowanceRequest.findMany({
      where: { status: DbAllowanceStatus.SUBMITTED },
      include: includeAllowance,
      orderBy: { submittedAt: "desc" },
    });

    const visible: AllowanceRequest[] = [];
    for (const record of records) {
      const allowed =
        access.role === "SUPER_ADMIN" ||
        (await canReview(prisma, actorId, record, access, "SUBMITTED"));

      if (!allowed) continue;
      const mapped = mapAllowance(record);
      if (mapped) visible.push(mapped);
    }

    return visible;
  },

  async listForDashboard(actorId) {
    const access = await getAccess(actorId);

    const dashboardRoles = [
      "FINANCE_OFFICER",
      "AREA_MANAGER",
      "BRANCH_MANAGER",
      "HR_OFFICER",
      "SUPER_ADMIN",
    ] as const;

    if (
      !access ||
      !dashboardRoles.includes(access.role as (typeof dashboardRoles)[number])
    ) {
      return [];
    }

    const records = await prisma.allowanceRequest.findMany({
      where: {
        status: { in: APP_DATABASE_STATUSES },
      },
      include: includeAllowance,
      orderBy: { submittedAt: "desc" },
    });

    return records
      .filter(
        (record) =>
          access.role === "SUPER_ADMIN" ||
          hasBranchScope(access, record.volunteer.application?.preferredBranch),
      )
      .map(mapAllowance)
      .filter((record): record is AllowanceRequest => record !== null);
  },

  async transitionStatus(input) {
    // Load trusted access context as part of this transition operation.
    const access = await getAccess(input.actorId);

    if (!access) return null;

    return prisma.$transaction(async (tx) => {
      const record = await getRecord(tx, input.id);

      if (
        !record ||
        record.status !== input.expectedStatus ||
        !(await canReview(
          tx,
          input.actorId,
          record,
          access,
          input.expectedStatus,
        ))
      ) {
        return null;
      }

      const supervisorAction =
        input.nextStatus === "FORWARDED_TO_FINANCE" ||
        input.nextStatus === "SUPERVISOR_REJECTED";

      const stage: ReviewStage = supervisorAction
        ? ReviewStage.FIELD_SUPERVISOR
        : ReviewStage.FINANCE;

      const action: ReviewAction =
        input.nextStatus === "FORWARDED_TO_FINANCE"
          ? ReviewAction.FORWARDED
          : input.nextStatus === "SUPERVISOR_REJECTED" ||
              input.nextStatus === "FINANCE_REJECTED"
            ? ReviewAction.REJECTED
            : ReviewAction.APPROVED;

      const updated = await tx.allowanceRequest.updateMany({
        where: {
          id: input.id,
          status: input.expectedStatus,
        },
        data: {
          status: input.nextStatus,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) return null;

      await tx.allowanceReview.create({
        data: {
          allowanceRequestId: input.id,
          reviewerId: input.actorId,
          stage,
          action,
          reason:
            action === ReviewAction.REJECTED
              ? (input.rejectionReason ?? null)
              : null,
        },
      });

      const result = await getRecord(tx, input.id);

      return result ? mapAllowance(result) : null;
    });
  },
};

export default repository;
