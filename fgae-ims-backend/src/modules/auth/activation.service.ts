
import { ActivationPurpose, Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { hashPassword } from "../../utils/password.js";
import {
  generateActivationToken,
  hashActivationToken,
} from "../../utils/activationToken.js";
import { getAccountActivationExpiryHours } from "../../config/accountActivation.js";

export const createAccountActivationInvitation = async (
  userId: string,
) => {
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          status: true,
        },
      });

      if (!user) {
        throw new AppError("User not found", 404);
      }

      if (user.status !== "PENDING") {
        throw new AppError(
          "Only pending accounts can receive activation invitations",
          400,
        );
      }

      // Invalidate any previous unused activation invitations.
      await tx.accountActivationToken.updateMany({
        where: {
          userId,
          purpose: ActivationPurpose.ACCOUNT_ACTIVATION,
          usedAt: null,
        },
        data: {
          usedAt: now,
        },
      });

      // Generate a new secure token.
      const rawToken = generateActivationToken();
      const tokenHash = hashActivationToken(rawToken);

      const expiresAt = new Date(
        now.getTime() +
          getAccountActivationExpiryHours() * 60 * 60 * 1000,
      );

      await tx.accountActivationToken.create({
        data: {
          userId,
          tokenHash,
          purpose: ActivationPurpose.ACCOUNT_ACTIVATION,
          expiresAt,
        },
      });

      // Return the raw token only so the caller can deliver the invitation.
      // Never store the raw token in the database.
      return {
        userId: user.id,
        email: user.email,
        token: rawToken,
        expiresAt,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};

export const createVolunteerAccountWithInvitation = async (
  volunteerId: string,
  actorId?: string,
) => {
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const volunteer = await tx.volunteer.findUnique({
        where: { id: volunteerId },
        select: {
          id: true,
          volunteerNumber: true,
          person: {
            select: {
              id: true,
              firstName: true,
              grandFatherName: true,
              lastName: true,
              email: true,
              user: {
                select: {
                  id: true,
                  email: true,
                  status: true,
                  roleAssignments: {
                    where: { revokedAt: null },
                    select: {
                      role: {
                        select: { code: true },
                      },
                    },
                  },
                },
              },
            },
          },
          application: {
            select: {
              status: true,
              payments: {
                where: { status: "VERIFIED" },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
      });

      if (!volunteer) {
        throw new AppError("Volunteer not found", 404);
      }

      if (
        volunteer.application.status !== "REGISTERED" ||
        volunteer.application.payments.length !== 1
      ) {
        throw new AppError(
          "Account invitation requires a registered volunteer with verified payment",
          400,
        );
      }

      const existingUser = volunteer.person.user;
      if (existingUser && existingUser.status !== "PENDING") {
        throw new AppError(
          "This volunteer account cannot receive an activation invitation",
          400,
        );
      }

      const role = await tx.role.findUnique({
        where: { code: "VOLUNTEER" },
        select: { id: true },
      });

      if (!role) {
        throw new AppError(
          "VOLUNTEER role is not configured",
          500,
        );
      }

      const user =
        existingUser ??
        (await tx.user.create({
          data: {
            email: volunteer.person.email,
            phone: null,
            firstName: volunteer.person.firstName,
            middleName: volunteer.person.grandFatherName,
            lastName: volunteer.person.lastName,
            status: "PENDING",
            personId: volunteer.person.id,
          },
          select: {
            id: true,
            email: true,
            status: true,
          },
        }));

      const hasVolunteerRole =
        existingUser?.roleAssignments.some(
          ({ role: assignedRole }) =>
            assignedRole.code === "VOLUNTEER",
        ) ?? false;

      if (!hasVolunteerRole) {
        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: role.id,
            assignedById: actorId ?? null,
          },
        });
      }

      await tx.accountActivationToken.updateMany({
        where: {
          userId: user.id,
          purpose: ActivationPurpose.ACCOUNT_ACTIVATION,
          usedAt: null,
        },
        data: { usedAt: now },
      });

      const rawToken = generateActivationToken();
      const expiresAt = new Date(
        now.getTime() +
          getAccountActivationExpiryHours() * 60 * 60 * 1000,
      );

      await tx.accountActivationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashActivationToken(rawToken),
          purpose: ActivationPurpose.ACCOUNT_ACTIVATION,
          expiresAt,
        },
      });

      await tx.notification.updateMany({
        where: {
          personId: volunteer.person.id,
          type: "ACCOUNT_INVITATION",
          status: "PENDING",
        },
        data: { status: "FAILED" },
      });

      const notification = await tx.notification.create({
        data: {
          personId: volunteer.person.id,
          type: "ACCOUNT_INVITATION",
          message:
            "Account activation invitation created for registered volunteer.",
          status: "PENDING",
        },
        select: { id: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: actorId ?? null,
          targetUserId: user.id,
          action: existingUser
            ? "ACCOUNT_INVITATION_RESENT"
            : "ACCOUNT_INVITATION_CREATED",
          entityType: "USER",
          entityId: user.id,
          metadata: {
            personId: volunteer.person.id,
            volunteerId: volunteer.id,
            volunteerNumber: volunteer.volunteerNumber,
          },
        },
      });

      return {
        userId: user.id,
        email: user.email,
        notificationId: notification.id,
        token: rawToken,
        expiresAt,
        volunteerName: [
          volunteer.person.firstName,
          volunteer.person.grandFatherName,
          volunteer.person.lastName,
        ]
          .filter((value): value is string => Boolean(value))
          .join(" "),
        volunteerNumber: volunteer.volunteerNumber,
        personId: volunteer.person.id,
        volunteerId: volunteer.id,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};

export const markAccountInvitationNotification = async (
  notificationId: string,
  status: "SENT" | "FAILED",
  actorId: string | null,
  metadata: {
    userId: string;
    personId: string;
    volunteerId: string;
    volunteerNumber: string;
  },
) => {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.notification.updateMany({
      where: { id: notificationId, status: "PENDING" },
      data: {
        status,
        sentAt: status === "SENT" ? new Date() : null,
      },
    });

    if (updated.count !== 1) {
      return false;
    }

    await tx.auditLog.create({
      data: {
        actorId,
        targetUserId: metadata.userId,
        action:
          status === "SENT"
            ? "ACCOUNT_INVITATION_SENT"
            : "ACCOUNT_INVITATION_FAILED",
        entityType: "USER",
        entityId: metadata.userId,
        metadata: {
          personId: metadata.personId,
          volunteerId: metadata.volunteerId,
          volunteerNumber: metadata.volunteerNumber,
        },
      },
    });

    return true;
  });
};

export const activateAccount = async (
  token: string,
  password: string,
) => {
  if (!token || !password) {
    throw new AppError("Token and password are required", 400);
  }

  // Hash the password before opening the transaction.
  const passwordHash = await hashPassword(password);
  const tokenHash = hashActivationToken(token);
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      // 1. Find a valid, unused, unexpired invitation.
      const invitation =
        await tx.accountActivationToken.findFirst({
          where: {
            tokenHash,
            purpose: ActivationPurpose.ACCOUNT_ACTIVATION,
            usedAt: null,
            expiresAt: { gt: now },
          },
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                id: true,
                status: true,
              },
            },
          },
        });

      if (!invitation) {
        throw new AppError(
          "Invalid or expired activation invitation",
          400,
        );
      }

      if (invitation.user.status !== "PENDING") {
        throw new AppError(
          "This account cannot be activated",
          400,
        );
      }

      // 2. Consume the token exactly once.
      const consumed =
        await tx.accountActivationToken.updateMany({
          where: {
            id: invitation.id,
            usedAt: null,
            expiresAt: { gt: now },
          },
          data: {
            usedAt: now,
          },
        });

      if (consumed.count !== 1) {
        throw new AppError(
          "This activation invitation has already been used",
          400,
        );
      }

      // 3. Create the user's credential.
      await tx.userCredential.create({
        data: {
          userId: invitation.userId,
          passwordHash,
          passwordChangedAt: now,
        },
      });

      // 4. Verify email and activate the account.
      const user = await tx.user.update({
        where: {
          id: invitation.userId,
        },
        data: {
          status: "ACTIVE",
          emailVerifiedAt: now,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          status: true,
          emailVerifiedAt: true,
        },
      });

      if ("auditLog" in tx) {
        await tx.auditLog.create({
          data: {
            targetUserId: invitation.userId,
            action: "ACCOUNT_ACTIVATED",
            entityType: "USER",
            entityId: invitation.userId,
            metadata: {
              activationMethod: "ACCOUNT_ACTIVATION_TOKEN",
            },
          },
        });
      }

      return {
        message: "Account activated successfully",
        user,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
