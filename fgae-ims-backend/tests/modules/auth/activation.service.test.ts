import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, hashPassword } = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  hashPassword: vi.fn(),
}));

const tx = vi.hoisted(() => ({
  volunteer: { findUnique: vi.fn() },
  role: { findUnique: vi.fn() },
  user: { create: vi.fn(), update: vi.fn() },
  userRole: { create: vi.fn() },
  accountActivationToken: {
    updateMany: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
  },
  notification: {
    updateMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  auditLog: { create: vi.fn() },
  userCredential: { create: vi.fn() },
}));

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));
vi.mock("../../../src/utils/password.js", () => ({ hashPassword }));

import {
  activateAccount,
  createVolunteerAccountWithInvitation,
} from "../../../src/modules/auth/activation.service.js";
import { activateSchema } from "../../../src/modules/auth/auth.validation.js";
import { hashActivationToken } from "../../../src/utils/activationToken.js";

const registeredVolunteer = (user: unknown = null) => ({
  id: "volunteer-id",
  volunteerNumber: "VOL-2026-0001",
  person: {
    id: "person-id",
    firstName: "Aster",
    grandFatherName: null,
    lastName: "Example",
    email: "volunteer@example.com",
    user,
  },
  application: {
    status: "REGISTERED",
    payments: [{ id: "verified-payment-id" }],
  },
});

describe("volunteer account activation service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
    );
    hashPassword.mockResolvedValue("secure-password-hash");

    tx.volunteer.findUnique.mockResolvedValue(registeredVolunteer());
    tx.role.findUnique.mockResolvedValue({ id: "volunteer-role-id" });
    tx.user.create.mockResolvedValue({
      id: "user-id",
      email: "volunteer@example.com",
      status: "PENDING",
    });
    tx.user.update.mockResolvedValue({
      id: "user-id",
      email: "volunteer@example.com",
      firstName: "Aster",
      lastName: "Example",
      status: "ACTIVE",
      emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
    });
    tx.accountActivationToken.updateMany.mockResolvedValue({ count: 1 });
    tx.accountActivationToken.create.mockResolvedValue({});
    tx.notification.updateMany.mockResolvedValue({ count: 0 });
    tx.notification.create.mockResolvedValue({
      id: "notification-id",
    });
    tx.notification.update.mockResolvedValue({});
    tx.auditLog.create.mockResolvedValue({});
    tx.userRole.create.mockResolvedValue({});
    tx.userCredential.create.mockResolvedValue({});
  });

  it("does not create an account or invitation without a registered volunteer", async () => {
    tx.volunteer.findUnique.mockResolvedValueOnce(null);

    await expect(
      createVolunteerAccountWithInvitation("volunteer-id", "staff-id"),
    ).rejects.toThrow("Volunteer not found");

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.accountActivationToken.create).not.toHaveBeenCalled();
    expect(tx.notification.create).not.toHaveBeenCalled();
  });

  it.each([
    {
      status: "AWAITING_PAYMENT",
      payments: [{ id: "payment-id" }],
    },
    {
      status: "REGISTERED",
      payments: [],
    },
  ])("rejects invitations without a registered, verified payment", async (application) => {
    tx.volunteer.findUnique.mockResolvedValueOnce({
      ...registeredVolunteer(),
      application,
    });

    await expect(
      createVolunteerAccountWithInvitation("volunteer-id", "staff-id"),
    ).rejects.toThrow(
      "Account invitation requires a registered volunteer with verified payment",
    );

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.accountActivationToken.create).not.toHaveBeenCalled();
  });

  it("creates a pending volunteer account and stores only a hashed token", async () => {
    const result = await createVolunteerAccountWithInvitation(
      "volunteer-id",
      "staff-id",
    );
    const tokenData =
      tx.accountActivationToken.create.mock.calls[0]?.[0].data;

    expect(result.token).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenData.tokenHash).toBe(
      hashActivationToken(result.token),
    );
    expect(tokenData).not.toHaveProperty("token");
    expect(tx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          personId: "person-id",
          status: "PENDING",
        }),
      }),
    );
    expect(tx.userRole.create).toHaveBeenCalledOnce();
    expect(tx.userCredential.create).not.toHaveBeenCalled();
    expect(tx.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "ACCOUNT_INVITATION",
          status: "PENDING",
        }),
      }),
    );
  });

  it("reuses a pending account and invalidates its previous invitation", async () => {
    tx.volunteer.findUnique.mockResolvedValueOnce(
      registeredVolunteer({
        id: "user-id",
        email: "volunteer@example.com",
        status: "PENDING",
        roleAssignments: [{ role: { code: "VOLUNTEER" } }],
      }),
    );

    const result = await createVolunteerAccountWithInvitation(
      "volunteer-id",
      "staff-id",
    );

    expect(result.userId).toBe("user-id");
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.userRole.create).not.toHaveBeenCalled();
    expect(tx.accountActivationToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user-id",
          usedAt: null,
        }),
      }),
    );
  });

  it("does not issue an invitation to an active account", async () => {
    tx.volunteer.findUnique.mockResolvedValueOnce(
      registeredVolunteer({
        id: "user-id",
        email: "volunteer@example.com",
        status: "ACTIVE",
        roleAssignments: [{ role: { code: "VOLUNTEER" } }],
      }),
    );

    await expect(
      createVolunteerAccountWithInvitation("volunteer-id", "staff-id"),
    ).rejects.toThrow(
      "This volunteer account cannot receive an activation invitation",
    );

    expect(tx.accountActivationToken.create).not.toHaveBeenCalled();
  });

  it("activates a pending account with a securely hashed password", async () => {
    tx.accountActivationToken.findFirst.mockResolvedValueOnce({
      id: "token-record-id",
      userId: "user-id",
      user: { id: "user-id", status: "PENDING" },
    });

    const result = await activateAccount(
      "raw-activation-token",
      "a-long-strong-password",
    );

    expect(
      tx.accountActivationToken.findFirst,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tokenHash: hashActivationToken("raw-activation-token"),
          usedAt: null,
          expiresAt: { gt: expect.any(Date) },
        }),
      }),
    );
    expect(tx.userCredential.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-id",
          passwordHash: "secure-password-hash",
        }),
      }),
    );
    expect(tx.userCredential.create).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: "a-long-strong-password",
        }),
      }),
    );
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
    expect(result.user.status).toBe("ACTIVE");
  });

  it("rejects invalid and expired tokens", async () => {
    tx.accountActivationToken.findFirst.mockResolvedValueOnce(null);

    await expect(
      activateAccount("invalid-token", "a-long-strong-password"),
    ).rejects.toThrow("Invalid or expired activation invitation");

    expect(tx.userCredential.create).not.toHaveBeenCalled();
  });

  it("rejects a token already consumed by a concurrent activation", async () => {
    tx.accountActivationToken.findFirst.mockResolvedValueOnce({
      id: "token-record-id",
      userId: "user-id",
      user: { id: "user-id", status: "PENDING" },
    });
    tx.accountActivationToken.updateMany.mockResolvedValueOnce({
      count: 0,
    });

    await expect(
      activateAccount("activation-token", "a-long-strong-password"),
    ).rejects.toThrow(
      "This activation invitation has already been used",
    );

    expect(tx.userCredential.create).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});

describe("activation request validation", () => {
  it("rejects passwords that do not meet the minimum length", () => {
    const result = activateSchema.safeParse({
      activationToken: "activation-token",
      password: "short",
    });

    expect(result.success).toBe(false);
  });

  it("rejects mismatched password confirmation", () => {
    const result = activateSchema.safeParse({
      activationToken: "activation-token",
      password: "a-long-strong-password",
      passwordConfirmation: "a-different-password",
    });

    expect(result.success).toBe(false);
  });

  it("accepts a valid activation request", () => {
    const result = activateSchema.safeParse({
      activationToken: "activation-token",
      password: "a-long-strong-password",
      passwordConfirmation: "a-long-strong-password",
    });

    expect(result.success).toBe(true);
  });
});
