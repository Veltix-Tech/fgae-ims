import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, tx } = vi.hoisted(() => {
  const tx = {
    department: { findFirst: vi.fn() },
    branch: { findFirst: vi.fn() },
    project: { findFirst: vi.fn() },
    skill: { count: vi.fn() },
    interest: { count: vi.fn() },
    person: { findFirst: vi.fn(), create: vi.fn() },
    volunteerApplication: { create: vi.fn() },
    volunteerApplicationPaymentToken: { create: vi.fn() },
  };
  return { tx, prisma: { $transaction: vi.fn() } };
});

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));

import { submitApplication } from "../../../src/modules/volunteers/volunteers.service.js";
import { createApplicationSchema } from "../../../src/modules/volunteers/volunteers.schema.js";

const base = {
  firstName: "Aster",
  lastName: "Example",
  gender: "FEMALE" as const,
  email: "aster-project@example.com",
  phone: "0912345678",
  dateOfBirth: "1998/05/15",
  departmentId: "550e8400-e29b-41d4-a716-446655440002",
  preferredBranchId: "550e8400-e29b-41d4-a716-446655440001",
};

describe("registration-time project preference", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
    tx.department.findFirst.mockResolvedValue({ id: base.departmentId });
    tx.branch.findFirst.mockResolvedValue({ id: base.preferredBranchId });
    tx.project.findFirst.mockResolvedValue({ id: "550e8400-e29b-41d4-a716-446655440003" });
    tx.person.findFirst.mockResolvedValue(null);
    tx.person.create.mockResolvedValue({ id: "person-id" });
    tx.volunteerApplication.create.mockResolvedValue({ id: "application-id" });
    tx.volunteerApplicationPaymentToken.create.mockResolvedValue({});
  });

  it("accepts an optional existing project while keeping department required", () => {
    const result = createApplicationSchema.safeParse({
      ...base,
      projectId: "550e8400-e29b-41d4-a716-446655440003",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.departmentId).toBe(base.departmentId);
  });

  it("persists the preference separately from assignments", async () => {
    const data = createApplicationSchema.parse({
      ...base,
      projectId: "550e8400-e29b-41d4-a716-446655440003",
    });

    await submitApplication(data, { channel: "PUBLIC" });

    expect(tx.project.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: data.projectId, status: { in: ["APPROVED", "ACTIVE"] } },
    }));
    expect(tx.volunteerApplication.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        departmentId: base.departmentId,
        preferredProjectId: data.projectId,
      }),
    }));
    expect(tx).not.toHaveProperty("volunteerAssignment");
  });

  it("allows an empty project preference", async () => {
    const data = createApplicationSchema.parse(base);
    await submitApplication(data, { channel: "STAFF_ASSISTED", submittedByUserId: "staff-id" });
    expect(tx.project.findFirst).not.toHaveBeenCalled();
    expect(tx.volunteerApplication.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ preferredProjectId: null }),
    }));
  });
});
