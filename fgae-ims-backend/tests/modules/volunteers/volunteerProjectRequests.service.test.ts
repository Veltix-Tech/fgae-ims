import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, tx, loadAccessContext } = vi.hoisted(() => {
  const tx = {
    volunteerProjectRequest: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    volunteerProjectRequestReview: { create: vi.fn() },
    branch: { findUnique: vi.fn() },
    healthFacility: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    volunteerAssignment: { create: vi.fn() },
    project: { update: vi.fn() },
  };
  return {
    tx,
    prisma: {
      $transaction: vi.fn(),
      branch: { findFirst: vi.fn() },
      volunteerProjectRequest: { findMany: vi.fn(), findUnique: vi.fn() },
    },
    loadAccessContext: vi.fn(),
  };
});

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));
vi.mock("../../../src/modules/auth/accessService.js", () => ({ loadAccessContext }));

import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";
import {
  approveProjectRequest,
  getProjectRequest,
  rejectProjectRequest,
} from "../../../src/modules/volunteers/volunteerProjectRequests.service.js";

const access = {
  role: "VOLUNTEER_MANAGER",
  rolePermissions: [PERMISSIONS.VOLUNTEER_READ, PERMISSIONS.VOLUNTEER_ASSIGN_TO_PROJECT],
  areaIds: ["area-1"],
  branchIds: [],
};

const pending = {
  id: "request-1",
  volunteerId: "volunteer-1",
  project: { id: "project-1", areaId: "area-1", status: "APPROVED" },
  status: "PENDING",
};

describe("volunteer project request workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadAccessContext.mockResolvedValue(access);
    prisma.branch.findFirst.mockResolvedValue({ id: "branch-1" });
    prisma.$transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
    tx.volunteerProjectRequest.update.mockResolvedValue({ id: "request-1", status: "REJECTED" });
    tx.volunteerProjectRequestReview.create.mockResolvedValue({});
    tx.branch.findUnique.mockResolvedValue({ id: "branch-1", areaId: "area-1", status: "ACTIVE" });
    tx.healthFacility.findUnique.mockResolvedValue(null);
    tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "FIELD_SUPERVISOR" } }],
      assignments: [{ areaId: "area-1", branchId: null }],
    });
    tx.volunteerAssignment.create.mockResolvedValue({ id: "assignment-1", status: "ACTIVE" });
    tx.project.update.mockResolvedValue({});
    tx.volunteerProjectRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.volunteerProjectRequest.findUniqueOrThrow.mockResolvedValue({ id: "request-1", status: "APPROVED" });
  });

  it("rejects a request with a durable review record", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      project: { areaId: "area-1" },
    });

    await rejectProjectRequest("manager-1", "request-1", "Not suitable");

    expect(tx.volunteerProjectRequest.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "REJECTED", rejectionReason: "Not suitable" }),
    }));
    expect(tx.volunteerProjectRequestReview.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "REJECTED", reason: "Not suitable" }),
    }));
  });

  it("requires assignment data and creates the assignment atomically on approval", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      volunteerId: "volunteer-1",
      applicationId: "application-1",
      volunteer: {
        id: "volunteer-1",
        applicationId: "application-1",
        application: { id: "application-1", status: "REGISTERED" },
      },
      application: {
        id: "application-1",
        status: "REGISTERED",
        volunteer: { id: "volunteer-1", applicationId: "application-1" },
      },
    });
    tx.volunteerProjectRequest.update.mockResolvedValue({ id: "request-1", status: "APPROVED" });

    const result = await approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1",
      supervisorId: "supervisor-1",
      startDate: "2026-12-01",
    });

    expect(tx.volunteerAssignment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        volunteerId: "volunteer-1",
        projectId: "project-1",
        branchId: "branch-1",
        supervisorId: "supervisor-1",
        status: "ACTIVE",
      }),
    }));
    expect(tx.volunteerProjectRequestReview.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "APPROVED" }),
    }));
    expect(result.assignment).toEqual({ id: "assignment-1", status: "ACTIVE" });
  });

  it("rejects an unregistered application before assignment", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      applicationId: "application-1",
      volunteer: {
        id: "volunteer-1",
        applicationId: "application-1",
        application: { id: "application-1", status: "AWAITING_PAYMENT" },
      },
      application: {
        id: "application-1",
        status: "AWAITING_PAYMENT",
        volunteer: { id: "volunteer-1", applicationId: "application-1" },
      },
    });

    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toMatchObject({ statusCode: 409 });
    expect(tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a volunteer/application mismatch before assignment", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      applicationId: "application-1",
      volunteer: {
        id: "volunteer-1",
        applicationId: "different-application",
        application: { id: "different-application", status: "REGISTERED" },
      },
      application: {
        id: "application-1",
        status: "REGISTERED",
        volunteer: { id: "volunteer-1", applicationId: "different-application" },
      },
    });

    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toMatchObject({ statusCode: 409 });
    expect(tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects invalid branch assignment details", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      volunteerId: "volunteer-1",
      applicationId: "application-1",
      volunteer: { id: "volunteer-1", applicationId: "application-1", application: { id: "application-1", status: "REGISTERED" } },
      application: { id: "application-1", status: "REGISTERED", volunteer: { id: "volunteer-1", applicationId: "application-1" } },
    });
    tx.branch.findUnique.mockResolvedValue(null);

    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "missing-branch", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toMatchObject({ statusCode: 400 });
    expect(tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("does not approve an already reviewed request", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({ ...pending, status: "REJECTED" });
    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toMatchObject({ statusCode: 404 });
    expect(tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rolls back approval when assignment creation fails", async () => {
    tx.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      volunteerId: "volunteer-1",
      applicationId: "application-1",
      volunteer: { id: "volunteer-1", applicationId: "application-1", application: { id: "application-1", status: "REGISTERED" } },
      application: { id: "application-1", status: "REGISTERED", volunteer: { id: "volunteer-1", applicationId: "application-1" } },
    });
    tx.volunteerAssignment.create.mockRejectedValue(new Error("assignment failed"));

    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toThrow("assignment failed");
    expect(tx.volunteerProjectRequestReview.create).not.toHaveBeenCalled();
  });

  it("hides a request outside the manager's area", async () => {
    prisma.volunteerProjectRequest.findUnique.mockResolvedValue({
      ...pending,
      project: { areaId: "outside-area" },
    });
    prisma.branch.findFirst.mockResolvedValue(null);

    await expect(getProjectRequest("manager-1", "request-1")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects an unauthorized manager before starting approval", async () => {
    loadAccessContext.mockResolvedValue({
      ...access,
      rolePermissions: [PERMISSIONS.VOLUNTEER_READ],
    });

    await expect(approveProjectRequest("manager-1", "request-1", {
      branchId: "branch-1", supervisorId: "supervisor-1", startDate: "2026-12-01",
    })).rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
