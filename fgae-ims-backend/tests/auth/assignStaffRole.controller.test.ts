
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assignUserRole: vi.fn(),
}));

vi.mock("../../src/modules/auth/roleManagement.service.js", () => ({
  assignUserRole: mocks.assignUserRole,
}));

import { assignStaffRole } from "../../src/modules/auth/auth.controller.js";

describe("Assign staff role controller", () => {
  const assignmentResult = {
    userId: "target-user-123",
    role: "BRANCH_MANAGER",
    organizationId: "org-123",
    areaId: "area-123",
    branchId: "branch-123",
    roleAssignmentId: "assignment-123",
  };

  const createMocks = (userId?: string) => {
    const req = {
      auth: userId ? { userId } : undefined,
      body: {
        targetUserId: "target-user-123",
        roleCode: "BRANCH_MANAGER",
        scope: {
          organizationId: "org-123",
          areaId: "area-123",
          branchId: "branch-123",
        },
        reason: "Staff reassignment",
      },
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
    mocks.assignUserRole.mockResolvedValue(assignmentResult);
  });

  it("assigns a staff role and returns success", async () => {
    const { req, res, next } = createMocks("actor-123");

    await assignStaffRole(req, res, next);

    expect(mocks.assignUserRole).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "actor-123",
        targetUserId: "target-user-123",
        roleCode: "BRANCH_MANAGER",
        scope: {
          organizationId: "org-123",
          areaId: "area-123",
          branchId: "branch-123",
        },
        reason: "Staff reassignment",
        metadata: {
          ipAddress: "127.0.0.1",
          userAgent: "Vitest",
        },
      }),
    );

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        data: assignmentResult,
      }),
    );

    expect(next).not.toHaveBeenCalled();
  });

 it("rejects a request without an authenticated user", async () => {
  const { req, res, next } = createMocks();

  await assignStaffRole(req, res, next);

  expect(next).toHaveBeenCalledWith(
    expect.objectContaining({
      message: "Authentication required",
      statusCode: 401,
    }),
  );

  expect(mocks.assignUserRole).not.toHaveBeenCalled();
  expect(res.status).not.toHaveBeenCalled();
});
  it("passes service errors to the error handler", async () => {
    mocks.assignUserRole.mockRejectedValue(
      new Error("You cannot assign this role"),
    );

    const { req, res, next } = createMocks("actor-123");

    await assignStaffRole(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "You cannot assign this role",
      }),
    );

    expect(res.status).not.toHaveBeenCalled();
  });
});
