import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminResetPassword: vi.fn(),
}));

vi.mock("../../src/modules/auth/adminPasswordReset.service.js", () => ({
  adminResetPassword: mocks.adminResetPassword,
}));

import { resetUserPassword } from "../../src/modules/auth/auth.controller.js";

describe("Admin password reset controller", () => {
  const resetResult = {
    user: {
      id: "user-123",
      email: "staff@example.com",
      status: "ACTIVE",
      role: "VOLUNTEER",
    },
    temporaryPassword: "123456",
  };

  const createMocks = (userId?: string) => {
    const req = {
      auth: userId ? { userId } : undefined,
      body: { targetUserId: "user-123" },
      ip: "127.0.0.1",
      get: vi.fn().mockReturnValue("Vitest"),
    } as any;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as any;

    const next = vi.fn();

    return { req, res, next };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminResetPassword.mockResolvedValue(resetResult);
  });

  it("resets a password and returns the temporary credentials", async () => {
    const { req, res, next } = createMocks("admin-123");

    await resetUserPassword(req, res, next);

    expect(mocks.adminResetPassword).toHaveBeenCalledWith({
      actorId: "admin-123",
      targetUserId: "user-123",
      metadata: {
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      },
    });

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        data: expect.objectContaining({
          temporaryPassword: "123456",
        }),
      }),
    );

    expect(next).not.toHaveBeenCalled();
  });

  it("rejects requests without an authenticated user", async () => {
    const { req, res, next } = createMocks();

    await resetUserPassword(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Authentication required",
      }),
    );

    expect(mocks.adminResetPassword).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("passes service errors to the error handler", async () => {
    mocks.adminResetPassword.mockRejectedValue(
      new Error("You cannot reset user passwords"),
    );

    const { req, res, next } = createMocks("admin-123");

    await resetUserPassword(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "You cannot reset user passwords",
      }),
    );

    expect(res.status).not.toHaveBeenCalled();
  });
});
