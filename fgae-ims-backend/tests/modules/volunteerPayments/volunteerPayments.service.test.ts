import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, transaction } = vi.hoisted(() => {
  const transaction = {
    $queryRaw: vi.fn(),
    volunteerApplicationPaymentToken: { findFirst: vi.fn() },
    department: { findFirst: vi.fn() },
    systemSetting: { findUnique: vi.fn() },
    volunteerApplication: { findUnique: vi.fn(), update: vi.fn() },
    payment: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    auditLog: { create: vi.fn() },
    volunteerNumberCounter: { upsert: vi.fn() },
    volunteer: { create: vi.fn() },
    volunteerProjectRequest: { findFirst: vi.fn(), create: vi.fn() },
    notification: { create: vi.fn() },
  };

  return {
    transaction,
    prisma: {
      $transaction: vi.fn(),
      user: { findUnique: vi.fn() },
      volunteerApplicationPaymentToken: { findFirst: vi.fn() },
      payment: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      },
      auditLog: { create: vi.fn() },
    },
  };
});

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));
vi.mock(
  "../../../src/modules/volunteers/volunteerInvitation.service.js",
  () => ({
    sendVolunteerAccountInvitation: vi.fn().mockResolvedValue({
      invitationSent: true,
    }),
  }),
);

import {
  createRegistrationPaymentRequest,
  finalizeVerifiedPayment,
  getRegistrationPaymentStatus,
  getMyPaymentHistory,
  processVerifiedProviderCallback,
  reconcileRegistrationPayment,
} from "../../../src/modules/volunteerPayments/volunteerPayments.service.js";
import { sendVolunteerAccountInvitation } from "../../../src/modules/volunteers/volunteerInvitation.service.js";
import { hashApplicationPaymentToken } from "../../../src/utils/applicationPaymentToken.js";
import type { PaymentProvider } from "../../../src/modules/volunteerPayments/paymentProvider.js";

const applicationId = "550e8400-e29b-41d4-a716-446655440000";
const departmentId = "550e8400-e29b-41d4-a716-446655440001";
const paymentId = "550e8400-e29b-41d4-a716-446655440002";
const token = "applicant-secret-token";
const payment = {
  id: paymentId,
  applicationId,
  amount: "75.00",
  currency: "ETB",
  status: "PENDING",
  paymentReference: "FGAE-payment-reference-012345678901",
  merchantOrderId: "FGAE-payment-reference-012345678901",
  providerOrderReference: "provider-order-reference",
  checkoutUrl: "https://payments.example.test/checkout",
  transactionReference: null,
  initiatedAt: new Date("2026-01-01T00:00:01Z"),
  createdAt: new Date("2026-01-01T00:00:00Z"),
  expiresAt: new Date("2099-01-02T00:00:00Z"),
  verifiedAt: null,
  lastReconciledAt: null,
  reconciliationAttemptCount: 0,
};

const eligibleApplication = {
  id: applicationId,
  personId: "person-id",
  status: "AWAITING_PAYMENT",
  departmentId,
  submittedByUserId: null,
  person: {
    phone: "0912345678",
    dateOfBirth: new Date("1995-05-15T00:00:00Z"),
  },
  applicationSkills: [],
  applicationInterests: [],
};

const provider: PaymentProvider = {
  isConfigured: true,
  createPaymentRequest: vi.fn(),
  queryPayment: vi.fn(),
  verifyCallback: vi.fn(),
};

describe("volunteer registration payments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
    );
    transaction.$queryRaw.mockResolvedValue([{ id: applicationId }]);
    transaction.volunteerApplicationPaymentToken.findFirst.mockResolvedValue({
      application: eligibleApplication,
    });
    transaction.department.findFirst.mockResolvedValue({ id: departmentId });
    transaction.payment.findFirst.mockResolvedValue(null);
    transaction.payment.findUniqueOrThrow.mockResolvedValue(payment);
    transaction.payment.create.mockResolvedValue(payment);
    transaction.payment.update.mockResolvedValue({
      ...payment,
      providerOrderReference: "provider-order-reference",
    });
    transaction.systemSetting.findUnique.mockResolvedValue({
      settingValue: "75.00",
    });
    transaction.volunteerApplication.update.mockResolvedValue({});
    transaction.volunteerApplication.findUnique.mockResolvedValue({
      id: applicationId,
      personId: "person-id",
      status: "AWAITING_PAYMENT",
      departmentId,
      submittedByUserId: null,
      person: { email: "applicant@example.test" },
      applicationSkills: [],
      applicationInterests: [],
      volunteer: null,
      payments: [],
      preferredProjectId: null,
    });
    transaction.volunteerNumberCounter.upsert.mockResolvedValue({
      lastNumber: 7,
    });
    transaction.volunteer.create.mockResolvedValue({
      id: "volunteer-id",
      volunteerNumber: "VOL-2026-0007",
    });
    transaction.payment.update.mockResolvedValue({ id: paymentId });
    transaction.notification.create.mockResolvedValue({});
    transaction.volunteerProjectRequest.findFirst.mockResolvedValue(null);
    transaction.volunteerProjectRequest.create.mockResolvedValue({ id: "request-id" });
    transaction.auditLog.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue({
      ...payment,
      checkoutUrl: "https://payments.example.test/checkout",
    });
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.findUnique.mockResolvedValue(payment);
    prisma.payment.findUniqueOrThrow.mockResolvedValue(payment);
    prisma.volunteerApplicationPaymentToken.findFirst.mockResolvedValue({
      applicationId,
    });
    prisma.auditLog.create.mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      person: { volunteer: { id: "volunteer-id" } },
    });
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.payment.count.mockResolvedValue(0);
  });

  it("creates a pending payment request from the configured fee and chosen department", async () => {
    vi.mocked(provider.createPaymentRequest).mockResolvedValue({
      checkoutUrl: "https://payments.example.test/checkout",
      providerOrderReference: "provider-order-reference",
      expiresAt: new Date("2099-01-02T00:00:00Z"),
    });

    const result = await createRegistrationPaymentRequest(
      applicationId,
      token,
      { departmentId },
      provider,
    );

    expect(
      transaction.volunteerApplicationPaymentToken.findFirst,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          applicationId,
          tokenHash: hashApplicationPaymentToken(token),
        }),
      }),
    );
    expect(transaction.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          applicationId,
          amount: expect.anything(),
          currency: "ETB",
          merchantOrderId: expect.stringMatching(/^FGAE-/),
          initiatedAt: expect.any(Date),
        }),
      }),
    );
    expect(provider.createPaymentRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: "75.00",
        currency: "ETB",
        applicantPhone: "0912345678",
      }),
    );
    expect(result.checkoutUrl).toBe("https://payments.example.test/checkout");
    expect(result.reused).toBe(false);
  });

  it("does not create a payment for an invalid applicant token", async () => {
    transaction.volunteerApplicationPaymentToken.findFirst.mockResolvedValueOnce(
      null,
    );

    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("rejects an underage applicant before creating a payment", async () => {
    transaction.volunteerApplicationPaymentToken.findFirst.mockResolvedValueOnce(
      {
        application: {
          ...eligibleApplication,
          person: {
            ...eligibleApplication.person,
            dateOfBirth: new Date("2015-05-15T00:00:00Z"),
          },
        },
      },
    );

    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("rejects cancelled and registered applications", async () => {
    for (const status of ["CANCELLED", "REGISTERED"]) {
      transaction.volunteerApplicationPaymentToken.findFirst.mockResolvedValueOnce(
        {
          application: { ...eligibleApplication, status },
        },
      );

      await expect(
        createRegistrationPaymentRequest(
          applicationId,
          token,
          { departmentId },
          provider,
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
    }

    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("rejects an inactive department", async () => {
    transaction.department.findFirst.mockResolvedValueOnce(null);

    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("rejects a payment department that differs from the application selection", async () => {
    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId: "550e8400-e29b-41d4-a716-446655440099" },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(transaction.department.findFirst).not.toHaveBeenCalled();
    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("requires a configured, positive registration fee", async () => {
    transaction.systemSetting.findUnique.mockResolvedValueOnce(null);
    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 503 });

    transaction.systemSetting.findUnique.mockResolvedValueOnce({
      settingValue: "-1",
    });
    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 500 });

    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("reuses a pending payment with a valid checkout URL", async () => {
    transaction.payment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...payment,
        expiresAt: new Date(Date.now() + 60_000),
      });

    const result = await createRegistrationPaymentRequest(
      applicationId,
      token,
      { departmentId },
      provider,
    );

    expect(result.reused).toBe(true);
    expect(provider.createPaymentRequest).not.toHaveBeenCalled();
    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("does not create another attempt while an uncertain payment is pending", async () => {
    transaction.payment.findFirst.mockResolvedValueOnce({
      ...payment,
      checkoutUrl: null,
      expiresAt: null,
    });

    await expect(
      createRegistrationPaymentRequest(
        applicationId,
        token,
        { departmentId },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(transaction.payment.create).not.toHaveBeenCalled();
  });

  it("fails closed when the provider is not configured", async () => {
    await expect(
      createRegistrationPaymentRequest(applicationId, token, { departmentId }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns payment status only for an applicant token and matching application", async () => {
    const result = await getRegistrationPaymentStatus(
      applicationId,
      payment.paymentReference,
      token,
    );

    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { applicationId, paymentReference: payment.paymentReference },
      }),
    );
    expect(result.status).toBe("PENDING");
  });

  it("does not expose another application's payment to an applicant token", async () => {
    prisma.volunteerApplicationPaymentToken.findFirst.mockResolvedValueOnce(
      null,
    );

    await expect(
      getRegistrationPaymentStatus(
        applicationId,
        payment.paymentReference,
        token,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.payment.findFirst).not.toHaveBeenCalled();
  });

  it("keeps a pending payment pending when provider query is pending", async () => {
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    vi.mocked(provider.queryPayment).mockResolvedValue({
      paymentReference: payment.paymentReference,
      merchantOrderId: payment.merchantOrderId,
      providerOrderReference: payment.providerOrderReference,
      transactionReference: null,
      amount: "75.00",
      currency: "ETB",
      status: "PENDING",
    });

    const result = await reconcileRegistrationPayment(paymentId, provider);
    expect(provider.queryPayment).toHaveBeenCalled();
    expect(result.status).toBe("PENDING");
  });

  it("rejects an invalid callback through the provider verification boundary", async () => {
    vi.mocked(provider.verifyCallback).mockRejectedValue(
      new Error("bad signature"),
    );

    await expect(
      processVerifiedProviderCallback(
        { rawBody: Buffer.from("{}"), headers: {} },
        provider,
      ),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.payment.findUnique).not.toHaveBeenCalled();
  });

  it("finalizes a verified payment exactly once and triggers account invitation", async () => {
    const verifiedStatus = {
      paymentReference: payment.paymentReference,
      merchantOrderId: payment.merchantOrderId,
      providerOrderReference: payment.providerOrderReference,
      transactionReference: "provider-transaction",
      amount: "75.00",
      currency: "ETB",
      status: "VERIFIED" as const,
    };
    transaction.payment.findUniqueOrThrow
      .mockResolvedValueOnce(payment)
      .mockResolvedValueOnce({ ...payment, status: "VERIFIED" });
    prisma.payment.findUniqueOrThrow.mockResolvedValue({
      ...payment,
      status: "VERIFIED",
      verifiedAt: new Date(),
    });

    await finalizeVerifiedPayment(paymentId, verifiedStatus, "QUERY");
    await finalizeVerifiedPayment(paymentId, verifiedStatus, "QUERY");

    expect(transaction.volunteer.create).toHaveBeenCalledTimes(1);
    expect(transaction.payment.update).toHaveBeenCalledTimes(1);
    expect(transaction.volunteerApplication.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: applicationId },
        data: { status: "REGISTERED" },
      }),
    );
    expect(sendVolunteerAccountInvitation).toHaveBeenCalledTimes(1);
  });

  it("creates one pending project request when registration includes a preference", async () => {
    transaction.volunteerApplication.findUnique.mockResolvedValueOnce({
      id: applicationId,
      personId: "person-id",
      status: "AWAITING_PAYMENT",
      departmentId,
      preferredProjectId: "project-id",
      submittedByUserId: null,
      person: { email: "applicant@example.test" },
      applicationSkills: [],
      applicationInterests: [],
      volunteer: null,
      payments: [],
    });
    transaction.payment.findUniqueOrThrow.mockResolvedValue(payment);
    prisma.payment.findUniqueOrThrow.mockResolvedValue({ ...payment, status: "VERIFIED" });

    await finalizeVerifiedPayment(
      paymentId,
      {
        paymentReference: payment.paymentReference,
        merchantOrderId: payment.merchantOrderId,
        providerOrderReference: payment.providerOrderReference,
        transactionReference: "provider-transaction",
        amount: "75.00",
        currency: "ETB",
        status: "VERIFIED",
      },
      "QUERY",
    );

    expect(transaction.volunteerProjectRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        volunteerId: "volunteer-id",
        applicationId,
        projectId: "project-id",
        status: "PENDING",
      }),
    });
  });

  it("is idempotent for repeated callbacks with a selected project", async () => {
    const selectedApplication = {
      id: applicationId,
      personId: "person-id",
      status: "AWAITING_PAYMENT",
      departmentId,
      preferredProjectId: "project-id",
      submittedByUserId: null,
      person: { email: "applicant@example.test" },
      applicationSkills: [],
      applicationInterests: [],
      volunteer: null,
      payments: [],
    };
    transaction.volunteerApplication.findUnique
      .mockResolvedValueOnce(selectedApplication)
      .mockResolvedValueOnce({ ...selectedApplication, status: "REGISTERED", volunteer: { id: "volunteer-id" } });
    transaction.payment.findUniqueOrThrow
      .mockResolvedValueOnce(payment)
      .mockResolvedValueOnce({ ...payment, status: "VERIFIED" });
    prisma.payment.findUniqueOrThrow.mockResolvedValue({ ...payment, status: "VERIFIED" });

    const callback = {
      paymentReference: payment.paymentReference,
      merchantOrderId: payment.merchantOrderId,
      providerOrderReference: payment.providerOrderReference,
      transactionReference: "provider-transaction",
      amount: "75.00",
      currency: "ETB",
      status: "VERIFIED" as const,
    };

    await finalizeVerifiedPayment(paymentId, callback, "QUERY");
    await finalizeVerifiedPayment(paymentId, callback, "QUERY");

    expect(transaction.volunteer.create).toHaveBeenCalledTimes(1);
    expect(transaction.volunteerProjectRequest.create).toHaveBeenCalledTimes(1);
    expect(transaction.volunteerApplication.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "REGISTERED" } }),
    );
    expect(transaction.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "VERIFIED" }) }),
    );
    expect(transaction.notification.create).toHaveBeenCalledTimes(1);
  });

  it("does not finalize payment when project request creation fails", async () => {
    transaction.volunteerApplication.findUnique.mockReset();
    transaction.payment.findUniqueOrThrow.mockReset();
    transaction.volunteerApplication.findUnique.mockResolvedValue({
      id: applicationId,
      personId: "person-id",
      status: "AWAITING_PAYMENT",
      departmentId,
      preferredProjectId: "project-id",
      submittedByUserId: null,
      person: { email: "applicant@example.test" },
      applicationSkills: [],
      applicationInterests: [],
      volunteer: null,
      payments: [],
    });
    transaction.payment.findUniqueOrThrow.mockResolvedValue(payment);
    transaction.volunteerProjectRequest.create.mockRejectedValueOnce(new Error("request creation failed"));

    await expect(finalizeVerifiedPayment(paymentId, {
      paymentReference: payment.paymentReference,
      merchantOrderId: payment.merchantOrderId,
      providerOrderReference: payment.providerOrderReference,
      transactionReference: "provider-transaction",
      amount: "75.00",
      currency: "ETB",
      status: "VERIFIED",
    }, "QUERY")).rejects.toThrow("request creation failed");

    expect(transaction.payment.update).not.toHaveBeenCalled();
    expect(transaction.volunteerApplication.update).not.toHaveBeenCalled();
    expect(transaction.notification.create).not.toHaveBeenCalled();
  });

  it("does not invoke finalization when provider amount differs", async () => {
    transaction.$queryRaw.mockResolvedValue([{ id: paymentId }]);
    transaction.payment.findUniqueOrThrow.mockResolvedValue({
      ...payment,
      amount: "75.00",
    });

    await expect(
      finalizeVerifiedPayment(
        paymentId,
        {
          paymentReference: payment.paymentReference,
          merchantOrderId: payment.merchantOrderId,
          providerOrderReference: payment.providerOrderReference,
          transactionReference: "provider-transaction",
          amount: "10.00",
          currency: "ETB",
          status: "VERIFIED",
        },
        "QUERY",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(transaction.volunteer.create).not.toHaveBeenCalled();
  });

  it("returns only the authenticated volunteer's payment history", async () => {
    prisma.payment.findMany.mockResolvedValueOnce([{
      id: paymentId,
      applicationId,
      amount: { toNumber: () => 75 },
      currency: "ETB",
      status: "PENDING",
      paymentReference: payment.paymentReference,
      providerOrderReference: "provider-order-reference",
      transactionReference: null,
      initiatedAt: payment.initiatedAt,
      createdAt: payment.createdAt,
      updatedAt: payment.createdAt,
      expiresAt: payment.expiresAt,
      verifiedAt: null,
    }]);
    prisma.payment.count.mockResolvedValueOnce(1);

    const result = await getMyPaymentHistory("550e8400-e29b-41d4-a716-446655440010", {
      page: 1,
      limit: 20,
    });

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          application: { volunteer: { id: "volunteer-id" } },
        }),
      }),
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: paymentId,
      amount: 75,
      currency: "ETB",
      initiatedAt: payment.initiatedAt,
    });
  });

  it("returns a valid empty response when the volunteer has no payments", async () => {
    const result = await getMyPaymentHistory("550e8400-e29b-41d4-a716-446655440010", {
      page: 1,
      limit: 20,
    });
    expect(result.items).toEqual([]);
    expect(result.pagination).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
  });

  it("does not return another volunteer's history and applies filters only within ownership scope", async () => {
    prisma.payment.findMany.mockResolvedValueOnce([]);
    prisma.payment.count.mockResolvedValueOnce(0);

    await getMyPaymentHistory("550e8400-e29b-41d4-a716-446655440010", {
      page: 2,
      limit: 5,
      status: "VERIFIED",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
    });

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          application: { volunteer: { id: "volunteer-id" } },
          status: "VERIFIED",
          createdAt: {
            gte: new Date("2026-01-01T00:00:00.000Z"),
            lte: new Date("2026-12-31T23:59:59.000Z"),
          },
        },
        skip: 5,
        take: 5,
      }),
    );
  });

  it("rejects users who are not linked to an active volunteer", async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      person: { volunteer: null },
    });
    await expect(
      getMyPaymentHistory("550e8400-e29b-41d4-a716-446655440010", {
        page: 1,
        limit: 20,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("never selects sensitive payment credentials or callback data", async () => {
    prisma.payment.findMany.mockResolvedValueOnce([]);
    await getMyPaymentHistory("550e8400-e29b-41d4-a716-446655440010", {
      page: 1,
      limit: 20,
    });

    const call = vi.mocked(prisma.payment.findMany).mock.calls.at(-1)?.[0];
    expect(call?.select).not.toHaveProperty("checkoutUrl");
    expect(call?.select).not.toHaveProperty("merchantOrderId");
    expect(call?.select).not.toHaveProperty("idempotencyKey");
  });
});
