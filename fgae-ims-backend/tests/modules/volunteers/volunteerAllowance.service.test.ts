import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, financeRepository } = vi.hoisted(() => ({
  prisma: {
    volunteer: { findFirst: vi.fn() },
    volunteerAssignment: { findMany: vi.fn(), findFirst: vi.fn() },
    allowanceRequest: { findMany: vi.fn(), findFirst: vi.fn() },
  },
  financeRepository: { create: vi.fn() },
}));

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));
vi.mock("../../../src/modules/finance/finance.prisma.repository.js", () => ({
  default: financeRepository,
}));

import {
  getMyAllowanceRequest,
  listMyActiveAssignments,
  listMyAllowanceRequests,
  submitMyAllowanceRequest,
} from "../../../src/modules/volunteers/volunteerAllowance.service.js";

const assignment = {
  id: "assignment-1",
  startDate: new Date("2026-01-01T00:00:00Z"),
  endDate: null,
  status: "ACTIVE",
  project: { id: "project-1", name: "Field Project" },
  branch: { id: "branch-1", code: "BR-1", name: "Main Branch" },
};

describe("volunteer allowance service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.volunteer.findFirst.mockResolvedValue({ id: "volunteer-1" });
    prisma.volunteerAssignment.findFirst.mockResolvedValue({ id: "assignment-1" });
    prisma.volunteerAssignment.findMany.mockResolvedValue([assignment]);
    prisma.allowanceRequest.findMany.mockResolvedValue([]);
    financeRepository.create.mockResolvedValue({ id: "allowance-1", status: "SUBMITTED" });
  });

  it("returns only the authenticated volunteer's eligible active assignments", async () => {
    await listMyActiveAssignments("user-1");

    expect(prisma.volunteerAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          volunteerId: "volunteer-1",
          status: "ACTIVE",
        }),
      }),
    );
  });

  it("submits through the Finance repository with authenticated ownership", async () => {
    await submitMyAllowanceRequest("user-1", {
      volunteerAssignmentId: "assignment-1",
      amount: 1500,
      currency: "ETB",
      reason: "Transportation and field activity expenses",
    });

    expect(financeRepository.create).toHaveBeenCalledWith({
      volunteerAssignmentId: "assignment-1",
      amount: 1500,
      currency: "ETB",
      reason: "Transportation and field activity expenses",
      requestedById: "user-1",
    });
  });

  it("rejects an assignment that is not owned by the volunteer", async () => {
    prisma.volunteerAssignment.findFirst.mockResolvedValueOnce(null);

    await expect(
      submitMyAllowanceRequest("user-1", {
        volunteerAssignmentId: "other-assignment",
        amount: 1500,
        currency: "ETB",
        reason: "Transportation and field activity expenses",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(financeRepository.create).not.toHaveBeenCalled();
  });

  it("returns only owned requests with complete chronological review history", async () => {
    prisma.allowanceRequest.findFirst.mockResolvedValue({
      id: "allowance-1",
      volunteerId: "volunteer-1",
      volunteerAssignmentId: "assignment-1",
      amount: 1500,
      currency: "ETB",
      reason: "Transportation and field activity expenses",
      status: "FORWARDED_TO_FINANCE",
      submittedAt: new Date("2026-12-01T00:00:00Z"),
      updatedAt: new Date("2026-12-02T00:00:00Z"),
      volunteerAssignment: assignment,
      reviews: [
        { reviewerId: "supervisor-1", stage: "FIELD_SUPERVISOR", action: "FORWARDED", reason: null, createdAt: new Date("2026-12-01T01:00:00Z") },
        { reviewerId: "finance-1", stage: "FINANCE", action: "APPROVED", reason: null, createdAt: new Date("2026-12-02T01:00:00Z") },
      ],
    });

    const result = await getMyAllowanceRequest("user-1", "allowance-1");

    expect(prisma.allowanceRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "allowance-1", requestedById: "user-1", volunteerId: "volunteer-1" },
      }),
    );
    expect(result.reviews).toHaveLength(2);
    expect(result.reviews[0].reviewerId).toBe("supervisor-1");
  });

  it("lists only requests owned by the authenticated volunteer", async () => {
    await listMyAllowanceRequests("user-1");

    expect(prisma.allowanceRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { requestedById: "user-1", volunteerId: "volunteer-1" },
      }),
    );
  });
});
