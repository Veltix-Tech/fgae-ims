import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createStaffAccount: vi.fn(),
}));

vi.mock("../../src/modules/auth/accountManagement.service.js", () => ({
  createStaffAccount: mocks.createStaffAccount,
}));

import { createStaffAccountWithInvitation } from "../../src/modules/auth/staffInvitation.service.js";

describe("Staff account creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates an account and returns its initial credentials", async () => {
    const account = {
      user: { id: "user-123", status: "ACTIVE" },
      role: "BRANCH_MANAGER",
      initialPassword: "123456",
    };

    mocks.createStaffAccount.mockResolvedValue(account);

    const result = await createStaffAccountWithInvitation({
      actorId: "actor-123",
      email: "staff@example.com",
      firstName: "Test",
      lastName: "Staff",
      roleCode: "BRANCH_MANAGER",
      organizationId: "org-123",
      branchId: "branch-123",
    });

    expect(mocks.createStaffAccount).toHaveBeenCalledOnce();
    expect(result).toEqual(account);
    expect(result.initialPassword).toMatch(/^\d{6}$/);
  });

  it("propagates account creation failures", async () => {
    mocks.createStaffAccount.mockRejectedValue(
      new Error("Account creation failed"),
    );

    await expect(
      createStaffAccountWithInvitation({
        actorId: "actor-123",
        email: "staff@example.com",
        firstName: "Test",
        lastName: "Staff",
        roleCode: "BRANCH_MANAGER",
        organizationId: "org-123",
      }),
    ).rejects.toThrow("Account creation failed");
  });
});
