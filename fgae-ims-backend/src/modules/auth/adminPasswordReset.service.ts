import { Prisma } from "@prisma/client";

import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { hashPassword } from "../../utils/password.js";
import { generateTemporaryPassword } from "./credentials.js";

type AdminPasswordResetInput = {
  actorId: string;
  targetUserId: string;
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
  };
};

export const adminResetPassword = async (input: AdminPasswordResetInput) => {
  if (!input.actorId || !input.targetUserId) {
    throw new AppError("Actor and target user are required", 400);
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: input.actorId },
        select: {
          status: true,
          roleAssignments: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
          assignments: {
            where: { revokedAt: null },
            select: { organizationId: true, areaId: true, branchId: true },
          },
        },
      });

      if (!actor || actor.status !== "ACTIVE") {
        throw new AppError("Active HR account required", 403);
      }

      if (actor.roleAssignments.length !== 1) {
        throw new AppError("Actor must have exactly one active role", 403);
      }

      const actorRole = actor.roleAssignments[0]?.role.code;

      if (actorRole !== "SUPER_ADMIN" && actorRole !== "HR_OFFICER") {
        throw new AppError("You cannot reset user passwords", 403);
      }

      const target = await tx.user.findUnique({
        where: { id: input.targetUserId },
        select: {
          id: true,
          email: true,
          phone: true,
          firstName: true,
          middleName: true,
          lastName: true,
          status: true,
          credential: { select: { id: true } },
          roleAssignments: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
          assignments: {
            where: { revokedAt: null },
            select: { organizationId: true, areaId: true, branchId: true },
          },
        },
      });

      if (!target || target.status !== "ACTIVE" || !target.credential) {
        throw new AppError("Active user account not found", 404);
      }

      if (target.roleAssignments.length !== 1) {
        throw new AppError("Target must have exactly one active role", 400);
      }

      const targetRole = target.roleAssignments[0]?.role.code;

      if (
        actorRole === "HR_OFFICER" &&
        ![
          "PROJECT_MANAGER",
          "BRANCH_MANAGER",
          "VOLUNTEER_MANAGER",
          "FIELD_SUPERVISOR",
          "FINANCE_OFFICER",
        ].includes(targetRole ?? "")
      ) {
        throw new AppError("You cannot reset this user's password", 403);
      }

      if (actorRole === "HR_OFFICER") {
        const hasScope = actor.assignments.some((actorAssignment) =>
          target.assignments.some((targetAssignment) => {
            if (
              actorAssignment.organizationId !== targetAssignment.organizationId
            ) {
              return false;
            }

            if (actorAssignment.branchId) {
              return actorAssignment.branchId === targetAssignment.branchId;
            }

            return (
              actorAssignment.areaId !== null &&
              actorAssignment.areaId === targetAssignment.areaId
            );
          }),
        );

        if (!hasScope) {
          throw new AppError(
            "You can only reset accounts within your assigned scope",
            403,
          );
        }
      }

      await tx.userCredential.update({
        where: { userId: target.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
        },
      });

      await tx.userSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.auditLog.create({
        data: {
          actorId: input.actorId,
          targetUserId: target.id,
          action: "USER_PASSWORD_RESET_BY_ADMIN",
          entityType: "USER",
          entityId: target.id,
          metadata: {
            targetRole: target.roleAssignments[0]?.role.code,
          },
          ipAddress: input.metadata?.ipAddress ?? null,
          userAgent: input.metadata?.userAgent ?? null,
        },
      });

      return {
        user: {
          id: target.id,
          email: target.email,
          phone: target.phone,
          firstName: target.firstName,
          middleName: target.middleName,
          lastName: target.lastName,
          status: target.status,
          role: target.roleAssignments[0]?.role.code,
        },
        temporaryPassword,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
