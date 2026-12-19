import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, transaction } = vi.hoisted(() => {
  const transaction = {
    department: { findFirst: vi.fn() },
    branch: { findFirst: vi.fn() },
    skill: { count: vi.fn() },
    interest: { count: vi.fn() },
    person: { findFirst: vi.fn(), create: vi.fn() },
    volunteerApplication: { create: vi.fn() },
    volunteerApplicationPaymentToken: { create: vi.fn() },
  };

  return {
    transaction,
    prisma: { $transaction: vi.fn() },
  };
});

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));

import { submitApplication } from "../../../src/modules/volunteers/volunteers.service.js";
import { createApplicationSchema } from "../../../src/modules/volunteers/volunteers.schema.js";
import { hashApplicationPaymentToken } from "../../../src/utils/applicationPaymentToken.js";

describe("volunteer application submission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
    );
    transaction.branch.findFirst.mockResolvedValue({ id: "branch-id" });
    transaction.department.findFirst.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440002",
    });
    transaction.person.findFirst.mockResolvedValue(null);
    transaction.person.create.mockResolvedValue({ id: "person-id" });
    transaction.volunteerApplication.create.mockResolvedValue({
      id: "application-id",
      status: "AWAITING_PAYMENT",
      departmentId: "550e8400-e29b-41d4-a716-446655440002",
    });
    transaction.volunteerApplicationPaymentToken.create.mockResolvedValue({});
  });

  it("retains the selected active department and issues a hashed payment token", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const data = createApplicationSchema.parse({
      firstName: "Aster",
      lastName: "Example",
      gender: "FEMALE",
      email: "aster@example.com",
      phone: "0912345678",
      dateOfBirth: "1998/05/15",
      departmentId: "550e8400-e29b-41d4-a716-446655440002",
      preferredBranchId: "550e8400-e29b-41d4-a716-446655440001",
    });

    try {
      const result = await submitApplication(data, { channel: "PUBLIC" });

      expect(result.application.departmentId).toBe(
        "550e8400-e29b-41d4-a716-446655440002",
      );
      expect(result.paymentAccessToken).toHaveLength(43);
      expect(result.paymentAccessTokenExpiresAt).toEqual(
        new Date("2026-01-31T00:00:00Z"),
      );
      expect(transaction.volunteerApplication.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            departmentId: "550e8400-e29b-41d4-a716-446655440002",
          }),
        }),
      );
      expect(
        transaction.volunteerApplicationPaymentToken.create,
      ).toHaveBeenCalledWith({
        data: {
          applicationId: "application-id",
          tokenHash: hashApplicationPaymentToken(result.paymentAccessToken),
          expiresAt: result.paymentAccessTokenExpiresAt,
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an inactive department before creating the application", async () => {
    transaction.department.findFirst.mockResolvedValueOnce(null);
    const data = createApplicationSchema.parse({
      firstName: "Aster",
      lastName: "Example",
      gender: "FEMALE",
      email: "aster@example.com",
      phone: "0912345678",
      dateOfBirth: "1998/05/15",
      departmentId: "550e8400-e29b-41d4-a716-446655440002",
      preferredBranchId: "550e8400-e29b-41d4-a716-446655440001",
    });

    await expect(submitApplication(data, { channel: "PUBLIC" })).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(transaction.volunteerApplication.create).not.toHaveBeenCalled();
  });
});
