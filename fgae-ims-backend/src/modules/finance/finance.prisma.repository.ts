import prisma from "../../config/db.js";
import { loadAccessContext } from "../auth/accessService.js";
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
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
};

type DbAllowance = any;

const mapAllowance = (record: DbAllowance): AllowanceRequest => ({
  id: record.id,
  volunteerId: record.volunteerId,
  amount: Number(record.amount),
  currency: record.currency,
  reason: record.reason,
  status: record.status as AllowanceStatus,
  submittedAt: record.submittedAt,
  reviewedById: record.reviews?.[0]?.reviewerId ?? null,
  rejectionReason:
    record.reviews?.[0]?.action === "REJECTED"
      ? record.reviews[0].reason
      : null,
});

const hasScope = (access: any, branch: any): boolean => {
  if (!access || !branch) return false;
  if (access.role === "SUPER_ADMIN") return true;

  return (
    access.branchIds?.includes(branch.id) ||
    access.areaIds?.includes(branch.areaId)
  );
};

const getAccess = async (actorId: string) => loadAccessContext(actorId);

const getRecord = async (id: string) =>
  prisma.allowanceRequest.findUnique({
    where: { id },
    include: includeAllowance,
  });

const canReview = async (
  actorId: string,
  record: DbAllowance,
  access: any,
): Promise<boolean> => {
  if (!access || !record) return false;

  if (access.role === "SUPER_ADMIN") return true;

  const branch = record.volunteer?.application?.preferredBranch;
  if (!hasScope(access, branch)) return false;

  if (access.role === "FINANCE_OFFICER") return true;

  if (access.role === "FIELD_SUPERVISOR") {
    const assignment = await prisma.volunteerAssignment.findFirst({
      where: {
        volunteerId: record.volunteerId,
        supervisorId: actorId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    return Boolean(assignment);
  }

  return false;
};

const repository: AllowanceRepository = {
  async create(input: CreateAllowanceInput & { requestedById: string }) {
    const user = await prisma.user.findUnique({
      where: { id: input.requestedById },
      select: { personId: true },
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

    const created = await prisma.allowanceRequest.create({
      data: {
        volunteerId: volunteer.id,
        requestedById: input.requestedById,
        amount: input.amount,
        currency: input.currency,
        reason: input.reason,
      },
      include: includeAllowance,
    });

    return mapAllowance(created);
  },

  async findById(id: string) {
    const record = await getRecord(id);
    return record ? mapAllowance(record) : null;
  },

  async canAccessAllowance(actorId: string, allowanceId: string) {
    const [access, record] = await Promise.all([
      getAccess(actorId),
      getRecord(allowanceId),
    ]);

    if (!access || !record) return false;
    if (access.role === "SUPER_ADMIN") return true;

    if (access.role === "VOLUNTEER" && record.requestedById === actorId) {
      return true;
    }

    return canReview(actorId, record, access);
  },

  async listForwardedForFinance(actorId: string) {
    const access = await getAccess(actorId);

    if (!access || !["FINANCE_OFFICER", "SUPER_ADMIN"].includes(access.role)) {
      return [];
    }

    const records = await prisma.allowanceRequest.findMany({
      where: { status: "FORWARDED_TO_FINANCE" },
      include: includeAllowance,
      orderBy: { submittedAt: "desc" },
    });

    return records
      .filter(
        (record) =>
          access.role === "SUPER_ADMIN" ||
          hasScope(access, record.volunteer.application.preferredBranch),
      )
      .map(mapAllowance);
  },

  async listForDashboard(actorId: string) {
    const access = await getAccess(actorId);

    if (!access || !["FINANCE_OFFICER", "SUPER_ADMIN"].includes(access.role)) {
      return [];
    }

    const records = await prisma.allowanceRequest.findMany({
      include: includeAllowance,
      orderBy: { submittedAt: "desc" },
    });

    return records
      .filter(
        (record) =>
          access.role === "SUPER_ADMIN" ||
          hasScope(access, record.volunteer.application.preferredBranch),
      )
      .map(mapAllowance);
  },

  async transitionStatus(input) {
    const access = await getAccess(input.actorId);
    const record = await getRecord(input.id);

    if (
      !record ||
      record.status !== input.expectedStatus ||
      !(await canReview(input.actorId, record, access))
    ) {
      return null;
    }

    const supervisorAction =
      input.nextStatus === "FORWARDED_TO_FINANCE" ||
      input.nextStatus === "SUPERVISOR_REJECTED";

    const stage = supervisorAction ? "FIELD_SUPERVISOR" : "FINANCE";
    const action =
      input.nextStatus === "FORWARDED_TO_FINANCE"
        ? "FORWARDED"
        : input.nextStatus === "SUPERVISOR_REJECTED" ||
            input.nextStatus === "FINANCE_REJECTED"
          ? "REJECTED"
          : "APPROVED";

    return prisma.$transaction(async (tx) => {
      const updated = await tx.allowanceRequest.updateMany({
        where: {
          id: input.id,
          status: input.expectedStatus as never,
        },
        data: {
          status: input.nextStatus as never,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) return null;

      await tx.allowanceReview.create({
        data: {
          allowanceRequestId: input.id,
          reviewerId: input.actorId,
          stage: stage as never,
          action: action as never,
          reason: input.rejectionReason ?? null,
        },
      });

      const result = await tx.allowanceRequest.findUnique({
        where: { id: input.id },
        include: includeAllowance,
      });

      return result ? mapAllowance(result) : null;
    });
  },
};

export default repository;
