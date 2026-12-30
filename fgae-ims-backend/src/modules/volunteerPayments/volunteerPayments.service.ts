import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { getTelebirrPaymentTimeoutMinutes } from "../../config/telebirr.config.js";
import { AppError } from "../../utils/AppError.js";
import { hashApplicationPaymentToken } from "../../utils/applicationPaymentToken.js";
import { getEthiopiaCurrentDate } from "../volunteers/ethiopianDate.js";
import { sendVolunteerAccountInvitation } from "../volunteers/volunteerInvitation.service.js";
import type {
  CreatePaymentRequestInput,
  MyPaymentHistoryQuery,
} from "./volunteerPayments.schema.js";
import type {
  PaymentProvider,
  ProviderPaymentStatus,
  VerifiedProviderCallback,
} from "./paymentProvider.js";
import { telebirrProvider } from "./telebirrProvider.js";

const REGISTRATION_FEE_SETTING_KEY = "VOLUNTEER_REGISTRATION_FEE";
const PAYMENT_SELECT = {
  id: true,
  applicationId: true,
  amount: true,
  currency: true,
  status: true,
  paymentReference: true,
  merchantOrderId: true,
  providerOrderReference: true,
  checkoutUrl: true,
  transactionReference: true,
  initiatedAt: true,
  createdAt: true,
  expiresAt: true,
  verifiedAt: true,
  lastReconciledAt: true,
  reconciliationAttemptCount: true,
} satisfies Prisma.PaymentSelect;

const PAYMENT_HISTORY_SELECT = {
  id: true,
  applicationId: true,
  amount: true,
  currency: true,
  status: true,
  paymentReference: true,
  providerOrderReference: true,
  transactionReference: true,
  initiatedAt: true,
  createdAt: true,
  updatedAt: true,
  expiresAt: true,
  verifiedAt: true,
} satisfies Prisma.PaymentSelect;

export type PaymentFinalizationSource = "CALLBACK" | "QUERY";

const requireProvider = (provider: PaymentProvider): void => {
  if (!provider.isConfigured) {
    throw new AppError("Telebirr integration is not configured", 503);
  }
};

const getRegistrationFee = async (
  transaction: Prisma.TransactionClient,
): Promise<Prisma.Decimal> => {
  const setting = await transaction.systemSetting.findUnique({
    where: { settingKey: REGISTRATION_FEE_SETTING_KEY },
    select: { settingValue: true },
  });

  if (!setting) {
    throw new AppError("Volunteer registration fee is not configured", 503);
  }

  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(setting.settingValue)) {
    throw new AppError(
      "Volunteer registration fee configuration is invalid",
      500,
    );
  }

  const amount = new Prisma.Decimal(setting.settingValue);
  if (!amount.isFinite() || amount.lte(0)) {
    throw new AppError(
      "Volunteer registration fee configuration is invalid",
      500,
    );
  }

  return amount;
};

const validateApplicationForPayment = (application: {
  status: string;
  departmentId: string | null;
  person: { phone: string; dateOfBirth: Date };
}): void => {
  if (application.status !== "AWAITING_PAYMENT") {
    throw new AppError(
      "Application is not eligible for registration payment",
      409,
    );
  }

  const currentDate = getEthiopiaCurrentDate();
  const dateOfBirth = application.person.dateOfBirth.toISOString().slice(0, 10);
  const age =
    Number(currentDate.slice(0, 4)) -
    Number(dateOfBirth.slice(0, 4)) -
    (currentDate.slice(5, 10) < dateOfBirth.slice(5, 10) ? 1 : 0);

  if (age < 18) {
    throw new AppError(
      "Applicant does not meet the minimum age requirement",
      409,
    );
  }

  if (!/^(?:\+?[1-9]\d{7,14}|0[79]\d{8})$/.test(application.person.phone)) {
    throw new AppError("Applicant phone number is invalid for payment", 400);
  }
};

const getApplicationForToken = async (
  transaction: Prisma.TransactionClient,
  applicationId: string,
  rawToken: string,
) => {
  const tokenAccess =
    await transaction.volunteerApplicationPaymentToken.findFirst({
      where: {
        applicationId,
        tokenHash: hashApplicationPaymentToken(rawToken),
        expiresAt: { gt: new Date() },
      },
      select: {
        application: {
          select: {
            id: true,
            personId: true,
            status: true,
            departmentId: true,
            submittedByUserId: true,
            person: {
              select: {
                phone: true,
                dateOfBirth: true,
              },
            },
            applicationSkills: {
              select: {
                skillId: true,
                proficiencyLevel: true,
              },
            },
            applicationInterests: {
              select: { interestId: true },
            },
          },
        },
      },
    });

  if (!tokenAccess) {
    throw new AppError("Application payment access not found", 404);
  }

  return tokenAccess.application;
};

const toPaymentReference = (): string =>
  `FGAE-${randomBytes(24).toString("base64url")}`;

const getPaymentForApplicant = async (
  applicationId: string,
  rawToken: string,
) => {
  const token = await prisma.volunteerApplicationPaymentToken.findFirst({
    where: {
      applicationId,
      tokenHash: hashApplicationPaymentToken(rawToken),
      expiresAt: { gt: new Date() },
    },
    select: { applicationId: true },
  });

  if (!token) {
    throw new AppError("Application payment access not found", 404);
  }

  return token;
};

export const createRegistrationPaymentRequest = async (
  applicationId: string,
  rawToken: string,
  input: CreatePaymentRequestInput,
  provider: PaymentProvider = telebirrProvider,
) => {
  requireProvider(provider);

  const created = await prisma.$transaction(
    async (transaction) => {
      await transaction.$queryRaw`
        SELECT "id"
        FROM "volunteer_applications"
        WHERE "id" = ${applicationId}::uuid
        FOR UPDATE
      `;

      const application = await getApplicationForToken(
        transaction,
        applicationId,
        rawToken,
      );
      validateApplicationForPayment(application);
      if (!application.departmentId) {
        throw new AppError(
          "Application must have a Department selected before payment",
          409,
        );
      }
      if (input.departmentId !== application.departmentId) {
        throw new AppError(
          "Payment Department must match the Department selected in the application",
          400,
        );
      }

      const verifiedPayment = await transaction.payment.findFirst({
        where: { applicationId, status: "VERIFIED" },
        select: { id: true },
      });
      if (verifiedPayment) {
        throw new AppError(
          "Application registration payment is already verified",
          409,
        );
      }

      const department = await transaction.department.findFirst({
        where: { id: application.departmentId, isActive: true },
        select: { id: true },
      });
      if (!department) {
        throw new AppError(
          "Selected department does not exist or is inactive",
          400,
        );
      }

      const now = new Date();
      const pending = await transaction.payment.findFirst({
        where: { applicationId, status: "PENDING" },
        select: {
          id: true,
          paymentReference: true,
          merchantOrderId: true,
          providerOrderReference: true,
          checkoutUrl: true,
          expiresAt: true,
        },
      });
      if (pending) {
        if (
          pending.checkoutUrl &&
          (!pending.expiresAt || pending.expiresAt > now)
        ) {
          return {
            existing: pending,
            applicantPhone: application.person.phone,
          };
        }

        throw new AppError(
          "An earlier payment attempt is still being reconciled; retry after checking its status",
          409,
        );
      }

      const amount = await getRegistrationFee(transaction);
      const paymentReference = toPaymentReference();
      const payment = await transaction.payment.create({
        data: {
          applicationId,
          amount,
          currency: "ETB",
          paymentReference,
          merchantOrderId: paymentReference,
          applicantPhone: application.person.phone,
          initiatedAt: now,
        },
        select: PAYMENT_SELECT,
      });

      await transaction.auditLog.create({
        data: {
          action: "PAYMENT_REQUEST_CREATED",
          entityType: "PAYMENT",
          entityId: payment.id,
          metadata: {
            applicationId,
            paymentId: payment.id,
            paymentReference,
            merchantOrderId: paymentReference,
            amount: amount.toString(),
            currency: payment.currency,
          },
        },
      });

      return { payment, applicantPhone: application.person.phone };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  if ("existing" in created) {
    if (!created.existing.checkoutUrl) {
      throw new AppError(
        "An earlier payment attempt is still being reconciled; check its status before retrying",
        409,
      );
    }

    return {
      payment: created.existing,
      checkoutUrl: created.existing.checkoutUrl,
      reused: true,
    };
  }

  try {
    const request = await provider.createPaymentRequest({
      paymentReference: created.payment.paymentReference,
      merchantOrderId: created.payment.merchantOrderId,
      amount: created.payment.amount.toString(),
      currency: created.payment.currency,
      applicantPhone: created.applicantPhone,
    });

    let checkoutUrl: URL;
    try {
      checkoutUrl = new URL(request.checkoutUrl);
    } catch {
      throw new AppError(
        "Payment provider returned an invalid checkout URL",
        502,
      );
    }

    if (
      checkoutUrl.protocol !== "https:" ||
      !request.providerOrderReference.trim()
    ) {
      throw new AppError(
        "Payment provider returned an invalid order response",
        502,
      );
    }

    const defaultExpiry = new Date(
      Date.now() + getTelebirrPaymentTimeoutMinutes() * 60 * 1000,
    );
    const expiresAt = request.expiresAt ?? defaultExpiry;
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new AppError("Payment provider returned an invalid expiry", 502);
    }

    const payment = await prisma.payment.update({
      where: { id: created.payment.id },
      data: {
        providerOrderReference: request.providerOrderReference,
        checkoutUrl: checkoutUrl.toString(),
        expiresAt,
      },
      select: PAYMENT_SELECT,
    });

    return {
      payment,
      checkoutUrl: checkoutUrl.toString(),
      reused: false,
    };
  } catch (error) {
    await prisma.auditLog.create({
      data: {
        action: "PAYMENT_REQUEST_FAILED",
        entityType: "PAYMENT",
        entityId: created.payment.id,
        metadata: {
          paymentReference: created.payment.paymentReference,
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
      },
    });

    if (error instanceof AppError) {
      throw error;
    }

    console.error("Payment request failed", {
      paymentId: created.payment.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AppError(
      "Payment request outcome is uncertain; check status before retrying",
      502,
    );
  }
};

export const getRegistrationPaymentStatus = async (
  applicationId: string,
  paymentReference: string,
  rawToken: string,
) => {
  await getPaymentForApplicant(applicationId, rawToken);
  const payment = await prisma.payment.findFirst({
    where: { applicationId, paymentReference },
    select: PAYMENT_SELECT,
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }
  return payment;
};

export const getMyPaymentHistory = async (
  userId: string,
  query: MyPaymentHistoryQuery,
) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      status: true,
      person: { select: { volunteer: { select: { id: true } } } },
    },
  });
  if (user?.status !== "ACTIVE" || !user.person?.volunteer) {
    throw new AppError("Volunteer account not found", 404);
  }

  const where: Prisma.PaymentWhereInput = {
    application: { volunteer: { id: user.person.volunteer.id } },
    ...(query.status ? { status: query.status } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      select: PAYMENT_HISTORY_SELECT,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    items: payments.map((payment) => ({ ...payment, amount: payment.amount.toNumber() })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getPaymentStatusById = async (
  paymentId: string,
  userId: string,
) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      ...PAYMENT_SELECT,
      application: {
        select: {
          preferredBranchId: true,
        },
      },
    },
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }

  const { canAccessBranch } =
    await import("../volunteers/volunteers.service.js");
  if (!(await canAccessBranch(userId, payment.application.preferredBranchId))) {
    throw new AppError("Payment not found", 404);
  }

  const { application: _application, ...safePayment } = payment;
  return safePayment;
};

const validateProviderPayment = (
  payment: {
    paymentReference: string;
    merchantOrderId: string;
    providerOrderReference: string | null;
    amount: Prisma.Decimal;
    currency: string;
  },
  providerStatus: ProviderPaymentStatus,
): void => {
  if (
    providerStatus.paymentReference !== payment.paymentReference ||
    providerStatus.merchantOrderId !== payment.merchantOrderId ||
    (payment.providerOrderReference !== null &&
      providerStatus.providerOrderReference !==
        payment.providerOrderReference) ||
    providerStatus.currency !== payment.currency
  ) {
    throw new AppError("Provider payment details do not match", 409);
  }

  let amount: Prisma.Decimal;
  try {
    amount = new Prisma.Decimal(providerStatus.amount);
  } catch {
    throw new AppError("Provider returned an invalid payment amount", 502);
  }
  if (!amount.isFinite() || !amount.equals(payment.amount)) {
    throw new AppError("Provider payment amount does not match", 409);
  }
};

export const finalizeVerifiedPayment = async (
  paymentId: string,
  providerStatus: ProviderPaymentStatus,
  source: PaymentFinalizationSource,
) => {
  if (!providerStatus.transactionReference) {
    throw new AppError(
      "Verified payment is missing its transaction reference",
      409,
    );
  }

  const finalized = await prisma.$transaction(
    async (transaction) => {
      const paymentRows = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "payments"
        WHERE "id" = ${paymentId}::uuid
        FOR UPDATE
      `;
      if (paymentRows.length !== 1) {
        throw new AppError("Payment not found", 404);
      }

      const payment = await transaction.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: {
          id: true,
          applicationId: true,
          amount: true,
          currency: true,
          status: true,
          paymentReference: true,
          merchantOrderId: true,
          providerOrderReference: true,
          transactionReference: true,
        },
      });
      validateProviderPayment(payment, providerStatus);

      if (payment.status === "VERIFIED") {
        return { paymentId, newlyFinalized: false, volunteerId: null };
      }
      if (payment.status !== "PENDING") {
        throw new AppError("Payment is no longer pending", 409);
      }

      const application = await transaction.volunteerApplication.findUnique({
        where: { id: payment.applicationId },
        select: {
          id: true,
          personId: true,
          status: true,
          departmentId: true,
          preferredProjectId: true,
          submittedByUserId: true,
          person: { select: { email: true } },
          applicationSkills: {
            select: { skillId: true, proficiencyLevel: true },
          },
          applicationInterests: {
            select: { interestId: true },
          },
          volunteer: { select: { id: true } },
          payments: {
            where: { status: "VERIFIED", id: { not: payment.id } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!application) {
        throw new AppError("Application not found", 404);
      }

      if (application.status === "REGISTERED" && application.volunteer) {
        throw new AppError(
          "Application is already registered through another payment",
          409,
        );
      }
      if (
        application.status !== "AWAITING_PAYMENT" ||
        !application.departmentId
      ) {
        throw new AppError("Application is not eligible for registration", 409);
      }
      if (application.payments.length > 0) {
        throw new AppError("Another payment has already been verified", 409);
      }

      const now = new Date();
      const year = now.getFullYear();
      const counter = await transaction.volunteerNumberCounter.upsert({
        where: { year },
        create: { year, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
        select: { lastNumber: true },
      });
      const volunteerNumber = `VOL-${year}-${String(counter.lastNumber).padStart(4, "0")}`;

      const volunteer = await transaction.volunteer.create({
        data: {
          applicationId: application.id,
          personId: application.personId,
          departmentId: application.departmentId,
          volunteerNumber,
          skills: {
            create: application.applicationSkills.flatMap((skill) =>
              skill.proficiencyLevel
                ? [
                    {
                      skillId: skill.skillId,
                      proficiencyLevel: skill.proficiencyLevel,
                    },
                  ]
                : [],
            ),
          },
          interests: {
            create: application.applicationInterests.map(({ interestId }) => ({
              interestId,
            })),
          },
        },
        select: { id: true, volunteerNumber: true },
      });

      if (application.preferredProjectId) {
        const existingProjectRequest =
          await transaction.volunteerProjectRequest.findFirst({
            where: {
              applicationId: application.id,
              projectId: application.preferredProjectId,
              status: "PENDING",
            },
            select: { id: true },
          });

        if (!existingProjectRequest) {
          await transaction.volunteerProjectRequest.create({
            data: {
              volunteerId: volunteer.id,
              applicationId: application.id,
              projectId: application.preferredProjectId,
              status: "PENDING",
            },
          });
        }
      }

      const verifiedPayment = await transaction.payment.update({
        where: { id: payment.id },
        data: {
          status: "VERIFIED",
          transactionReference: providerStatus.transactionReference,
          ...(providerStatus.providerOrderReference
            ? {
                providerOrderReference: providerStatus.providerOrderReference,
              }
            : {}),
          verifiedAt: now,
        },
        select: { id: true },
      });
      await transaction.volunteerApplication.update({
        where: { id: application.id },
        data: { status: "REGISTERED" },
      });

      await transaction.notification.create({
        data: {
          personId: application.personId,
          type: "REGISTRATION",
          message: "Volunteer registration completed successfully.",
          status: "PENDING",
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: application.submittedByUserId,
          action: "VOLUNTEER_REGISTRATION_FINALIZED",
          entityType: "VOLUNTEER",
          entityId: volunteer.id,
          metadata: {
            applicationId: application.id,
            paymentId: verifiedPayment.id,
            paymentReference: payment.paymentReference,
            merchantOrderId: payment.merchantOrderId,
            transactionReference: providerStatus.transactionReference,
            amount: payment.amount.toString(),
            currency: payment.currency,
            source,
            volunteerNumber,
          },
        },
      });
      return {
        paymentId,
        newlyFinalized: true,
        volunteerId: volunteer.id,
        actorId: application.submittedByUserId,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  if (finalized.newlyFinalized && finalized.volunteerId) {
    try {
      await sendVolunteerAccountInvitation(
        finalized.volunteerId,
        finalized.actorId,
      );
    } catch (error) {
      console.error("Volunteer activation invitation could not be triggered", {
        volunteerId: finalized.volunteerId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  return prisma.payment.findUniqueOrThrow({
    where: { id: paymentId },
    select: PAYMENT_SELECT,
  });
};

const applyProviderStatus = async (
  paymentId: string,
  providerStatus: ProviderPaymentStatus,
  source: PaymentFinalizationSource,
) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      applicationId: true,
      amount: true,
      currency: true,
      status: true,
      paymentReference: true,
      merchantOrderId: true,
      providerOrderReference: true,
    },
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }
  validateProviderPayment(payment, providerStatus);

  if (providerStatus.status === "VERIFIED") {
    return finalizeVerifiedPayment(paymentId, providerStatus, source);
  }
  if (payment.status !== "PENDING" || providerStatus.status === "PENDING") {
    return prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: PAYMENT_SELECT,
    });
  }

  return prisma.$transaction(
    async (transaction) => {
      const update = await transaction.payment.updateMany({
        where: { id: paymentId, status: "PENDING" },
        data: {
          status: providerStatus.status,
          ...(providerStatus.transactionReference
            ? { transactionReference: providerStatus.transactionReference }
            : {}),
          ...(providerStatus.providerOrderReference
            ? {
                providerOrderReference: providerStatus.providerOrderReference,
              }
            : {}),
          ...(providerStatus.status === "EXPIRED"
            ? { expiresAt: new Date() }
            : {}),
        },
      });
      if (update.count === 1) {
        await transaction.auditLog.create({
          data: {
            action:
              providerStatus.status === "FAILED"
                ? "PAYMENT_FAILED"
                : "PAYMENT_EXPIRED",
            entityType: "PAYMENT",
            entityId: paymentId,
            metadata: {
              paymentReference: payment.paymentReference,
              source,
              fromStatus: "PENDING",
              toStatus: providerStatus.status,
            },
          },
        });
      }
      return transaction.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: PAYMENT_SELECT,
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
};

export const reconcileRegistrationPayment = async (
  paymentId: string,
  provider: PaymentProvider = telebirrProvider,
) => {
  requireProvider(provider);
  const now = new Date();
  const cooldown = 30_000;
  const claimed = await prisma.payment.updateMany({
    where: {
      id: paymentId,
      status: "PENDING",
      OR: [
        { lastReconciledAt: null },
        { lastReconciledAt: { lte: new Date(now.getTime() - cooldown) } },
      ],
    },
    data: {
      lastReconciledAt: now,
      reconciliationAttemptCount: { increment: 1 },
    },
  });

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: PAYMENT_SELECT,
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }
  if (payment.status !== "PENDING" || claimed.count === 0) {
    return payment;
  }

  await prisma.auditLog.create({
    data: {
      action: "PAYMENT_RECONCILIATION_ATTEMPTED",
      entityType: "PAYMENT",
      entityId: payment.id,
      metadata: {
        paymentReference: payment.paymentReference,
        merchantOrderId: payment.merchantOrderId,
      },
    },
  });

  let status: ProviderPaymentStatus;
  try {
    status = await provider.queryPayment({
      paymentReference: payment.paymentReference,
      merchantOrderId: payment.merchantOrderId,
      providerOrderReference: payment.providerOrderReference,
    });
  } catch (error) {
    await prisma.auditLog.create({
      data: {
        action: "PAYMENT_RECONCILIATION_FAILED",
        entityType: "PAYMENT",
        entityId: payment.id,
        metadata: { paymentReference: payment.paymentReference },
      },
    });
    console.error("Payment reconciliation failed", {
      paymentId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AppError("Payment status could not be reconciled", 502);
  }

  return applyProviderStatus(payment.id, status, "QUERY");
};

export const verifyRegistrationPayment = async (
  applicationId: string,
  paymentReference: string,
  rawToken: string,
  provider: PaymentProvider = telebirrProvider,
) => {
  await getPaymentForApplicant(applicationId, rawToken);
  const payment = await prisma.payment.findFirst({
    where: { applicationId, paymentReference },
    select: { id: true },
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }
  return reconcileRegistrationPayment(payment.id, provider);
};

export const processVerifiedProviderCallback = async (
  input: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
  },
  provider: PaymentProvider = telebirrProvider,
) => {
  requireProvider(provider);

  let callback: VerifiedProviderCallback;
  try {
    callback = await provider.verifyCallback(input);
  } catch (error) {
    await prisma.auditLog.create({
      data: {
        action: "PAYMENT_CALLBACK_REJECTED",
        entityType: "PAYMENT",
        metadata: {
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
      },
    });
    throw new AppError("Telebirr callback could not be verified", 401);
  }

  const payment = await prisma.payment.findUnique({
    where: { merchantOrderId: callback.merchantOrderId },
    select: { id: true },
  });
  if (!payment) {
    throw new AppError("Payment not found", 404);
  }

  await prisma.auditLog.create({
    data: {
      action: "PAYMENT_CALLBACK_RECEIVED",
      entityType: "PAYMENT",
      entityId: payment.id,
      metadata: {
        merchantOrderId: callback.merchantOrderId,
        paymentReference: callback.paymentReference,
        status: callback.status,
      },
    },
  });
  return applyProviderStatus(payment.id, callback, "CALLBACK");
};
