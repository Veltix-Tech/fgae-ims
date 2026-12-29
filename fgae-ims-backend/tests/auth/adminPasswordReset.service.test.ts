import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  userFindUnique: vi.fn(),
  credentialUpdate: vi.fn(),
  sessionUpdateMany: vi.fn(),
  auditLogCreate: vi.fn(),
  hashPassword: vi.fn(),
  generateTemporaryPassword: vi.fn(),
}));

vi.mock("../../src/config/db.js", () => ({
  default: { $transaction: mocks.transaction },
}));

vi.mock("../../src/utils/password.js", () => ({
  hashPassword: mocks.hashPassword,
}));

vi.mock("../../src/modules/auth/credentials.js", () => ({
  generateTemporaryPassword: mocks.generateTemporaryPassword,
}));

import { adminResetPassword } from "../../src/modules/auth/adminPasswordReset.service.js";

const tx = {
  user: { findUnique: mocks.userFindUnique },
  userCredential: { update: mocks.credentialUpdate },
  userSession: { updateMany: mocks.sessionUpdateMany },
  auditLog: { create: mocks.auditLogCreate },
};

const superAdmin = {
  status: "ACTIVE",
  roleAssignments: [{ role: { code: "SUPER_ADMIN" } }],
  assignments: [],
};

const hrOfficer = {
  status: "ACTIVE",
  roleAssignments: [{ role: { code: "HR_OFFICER" } }],
  assignments: [
    {
      organizationId: "org-1",
      areaId: "area-1",
      branchId: null,
    },
  ],
};

const targetUser = {
  id: "target-1",
  email: "staff@example.com",
  phone: "0911000000",
  firstName: "Staff",
  middleName: "Test",
  lastName: "Member",
  status: "ACTIVE",
  credential: { id: "credential-1" },
  roleAssignments: [{ role: { code: "PROJECT_MANAGER" } }],
  assignments: [
    {
      organizationId: "org-1",
      areaId: "area-1",
      branchId: "branch-1",
    },
  ],
};

const reset = (actor: typeof superAdmin | typeof hrOfficer) => {
  mocks.userFindUnique
    .mockResolvedValueOnce(actor)
    .mockResolvedValueOnce(targetUser);
};

describe("adminResetPassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(
      async (callback: (client: typeof tx) => unknown) => callback(tx),
    );

    mocks.generateTemporaryPassword.mockReturnValue("123456");
    mocks.hashPassword.mockResolvedValue("hashed-password");
    mocks.credentialUpdate.mockResolvedValue({});
    mocks.sessionUpdateMany.mockResolvedValue({ count: 2 });
    mocks.auditLogCreate.mockResolvedValue({});
  });

  it("allows Super Admin to reset an active user's password", async () => {
    reset(superAdmin);

    const result = await adminResetPassword({
      actorId: "admin-1",
      targetUserId: "target-1",
    });

    expect(result.temporaryPassword).toBe("123456");
    expect(result.user.id).toBe("target-1");

    expect(mocks.credentialUpdate).toHaveBeenCalledWith({
      where: { userId: "target-1" },
      data: expect.objectContaining({
        passwordHash: "hashed-password",
      }),
    });
  });

  it("allows HR Officer to reset a user within their area", async () => {
    reset(hrOfficer);

    const result = await adminResetPassword({
      actorId: "hr-1",
      targetUserId: "target-1",
    });

    expect(result.temporaryPassword).toBe("123456");
    expect(mocks.credentialUpdate).toHaveBeenCalledOnce();
  });

  it("rejects HR Officer resetting a user outside their scope", async () => {
    const outsideTarget = {
      ...targetUser,
      assignments: [
        {
          organizationId: "org-1",
          areaId: "area-2",
          branchId: "branch-2",
        },
      ],
    };

    mocks.userFindUnique
      .mockResolvedValueOnce(hrOfficer)
      .mockResolvedValueOnce(outsideTarget);

    await expect(
      adminResetPassword({
        actorId: "hr-1",
        targetUserId: "target-1",
      }),
    ).rejects.toThrow("You can only reset accounts within your assigned scope");

    expect(mocks.credentialUpdate).not.toHaveBeenCalled();
  });

  it("rejects roles other than Super Admin and HR Officer", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "AREA_MANAGER" } }],
      assignments: [],
    });

    await expect(
      adminResetPassword({
        actorId: "manager-1",
        targetUserId: "target-1",
      }),
    ).rejects.toThrow("You cannot reset user passwords");

    expect(mocks.credentialUpdate).not.toHaveBeenCalled();
  });

  it("revokes active sessions and records an audit log", async () => {
    reset(superAdmin);

    await adminResetPassword({
      actorId: "admin-1",
      targetUserId: "target-1",
      metadata: {
        ipAddress: "127.0.0.1",
        userAgent: "test-agent",
      },
    });

    expect(mocks.sessionUpdateMany).toHaveBeenCalledWith({
      where: { userId: "target-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });

    expect(mocks.auditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "admin-1",
        targetUserId: "target-1",
        action: "USER_PASSWORD_RESET_BY_ADMIN",
        entityType: "USER",
        entityId: "target-1",
        ipAddress: "127.0.0.1",
        userAgent: "test-agent",
      }),
    });
  });
});
