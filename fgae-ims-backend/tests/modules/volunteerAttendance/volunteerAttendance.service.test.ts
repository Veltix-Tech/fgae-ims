import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  loadAccessContext: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn() },
    volunteerAssignment: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    volunteerAttendance: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    volunteer: { findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    branch: { findFirst: vi.fn() },
  },
  tx: {
    user: { findUnique: vi.fn() },
    volunteerAssignment: { findUnique: vi.fn() },
    volunteerAttendance: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("../../../src/config/db.js", () => ({
  default: {
    $transaction: mocks.transaction,
    ...mocks.prisma,
  },
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mocks.loadAccessContext,
}));

import {
  getVolunteerAttendanceToday,
  markAttendance,
  verifyAttendanceRecord,
  getMyVolunteerAttendance,
  rejectAttendanceRecord,
} from "../../../src/modules/volunteerAttendance/volunteerAttendance.service.js";

const metadata = { actorId: "volunteer-user-id" };

describe("daily volunteer attendance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAccessContext.mockResolvedValue({
      role: "VOLUNTEER",
      rolePermissions: [],
      areaIds: ["area-id"],
      branchIds: ["branch-id"],
    });
    mocks.transaction.mockImplementation(
      async (callback: (tx: typeof mocks.tx) => unknown) => callback(mocks.tx),
    );
    mocks.tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      personId: "person-id",
      person: { volunteer: { id: "volunteer-id", volunteerNumber: "VOL-001" } },
    });
    mocks.tx.volunteerAssignment.findUnique.mockResolvedValue({
      id: "assignment-id",
      volunteerId: "volunteer-id",
      status: "ACTIVE",
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      endDate: null,
      branchId: "branch-id",
      branch: { id: "branch-id", areaId: "area-id" },
      supervisorId: "supervisor-id",
    });
    mocks.tx.volunteerAttendance.findUnique.mockResolvedValue(null);
    mocks.tx.volunteerAttendance.create.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      status: "PRESENT",
      verificationStatus: "PENDING",
      createdAt: new Date("2026-12-08T14:30:00.000Z"),
    });
    mocks.tx.auditLog.create.mockResolvedValue({});
  });

  it("marks attendance at 5:59 PM Addis Ababa time", async () => {
    const result = await markAttendance(
      "volunteer-user-id",
      { assignmentId: "assignment-id" },
      metadata,
      new Date("2026-12-08T14:59:00.000Z"),
    );
    expect(result.status).toBe("PRESENT");
    expect(result.verificationStatus).toBe("PENDING");
    expect(mocks.tx.volunteerAttendance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          activityDate: new Date("2026-12-08T00:00:00.000Z"),
          status: "PRESENT",
          verificationStatus: "PENDING",
        }),
      }),
    );
  });

  it("marks attendance at 11:59 PM Addis Ababa time", async () => {
    await markAttendance(
      "volunteer-user-id",
      { assignmentId: "assignment-id" },
      metadata,
      new Date("2026-12-08T20:59:59.000Z"),
    );
    expect(mocks.tx.volunteerAttendance.create).toHaveBeenCalled();
  });

  it("uses the new date immediately after Addis Ababa midnight", async () => {
    await markAttendance(
      "volunteer-user-id",
      { assignmentId: "assignment-id" },
      metadata,
      new Date("2026-12-08T21:00:00.000Z"),
    );
    expect(mocks.tx.volunteerAttendance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          activityDate: new Date("2026-12-09T00:00:00.000Z"),
        }),
      }),
    );
  });

  it("returns NOT_SUBMITTED for today's assignment", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({
      person: { volunteer: { id: "volunteer-id" } },
    });
    mocks.prisma.volunteerAssignment.findMany.mockResolvedValue([
      {
        id: "assignment-id",
        project: { id: "project-id", name: "Project" },
        branch: { id: "branch-id", name: "Branch" },
        healthFacility: null,
      },
    ]);
    mocks.prisma.volunteerAttendance.findMany.mockResolvedValue([]);

    const result = await getVolunteerAttendanceToday(
      "volunteer-user-id",
      new Date("2026-12-08T14:59:00.000Z"),
    );
    expect(result.assignments[0]?.attendanceStatus).toBe("NOT_SUBMITTED");
  });

  it("returns only the authenticated volunteer's attendance history", async () => {
    mocks.tx.volunteerAttendance.findMany.mockResolvedValue([
      { id: "owned-attendance", assignment: { volunteerId: "volunteer-id" } },
    ]);
    mocks.tx.volunteerAttendance.count.mockResolvedValue(1);

    const result = await getMyVolunteerAttendance("volunteer-user-id", {
      page: 1,
      limit: 20,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    });

    expect(result.pagination.total).toBe(1);
    expect(mocks.tx.volunteerAttendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          assignment: { volunteerId: "volunteer-id" },
          activityDate: {
            gte: new Date("2026-12-01T00:00:00.000Z"),
            lte: new Date("2026-12-31T00:00:00.000Z"),
          },
        }),
      }),
    );
  });

  it("allows a supervisor to verify yesterday's pending attendance today", async () => {
    mocks.loadAccessContext.mockResolvedValue({
      role: "FIELD_SUPERVISOR",
      rolePermissions: ["volunteer:read", "attendance:review"],
      areaIds: ["area-id"],
      branchIds: ["branch-id"],
    });
    mocks.prisma.volunteerAttendance.findUnique.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      verificationStatus: "PENDING",
      assignmentId: "assignment-id",
      assignment: {
        supervisorId: "supervisor-id",
        branchId: "branch-id",
        branch: { areaId: "area-id" },
      },
    });
    mocks.tx.volunteerAttendance.update.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      assignmentId: "assignment-id",
      verificationStatus: "VERIFIED",
      verifiedById: "supervisor-id",
      verifiedAt: new Date("2026-12-09T12:00:00.000Z"),
    });

    const result = await verifyAttendanceRecord(
      "supervisor-id",
      "attendance-id",
      "2026-12-08",
      { actorId: "supervisor-id" },
    );
    expect(result.activityDate.toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(result.verificationStatus).toBe("VERIFIED");
  });

  it("allows the responsible supervisor to reject without a reason", async () => {
    mocks.loadAccessContext.mockResolvedValue({
      role: "FIELD_SUPERVISOR",
      rolePermissions: ["volunteer:read", "attendance:review"],
      areaIds: ["area-id"],
      branchIds: ["branch-id"],
    });
    mocks.prisma.volunteerAttendance.findUnique.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      verificationStatus: "PENDING",
      assignmentId: "assignment-id",
      assignment: {
        supervisorId: "supervisor-id",
        branchId: "branch-id",
        branch: { areaId: "area-id" },
      },
    });
    mocks.tx.volunteerAttendance.update.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      verificationStatus: "REJECTED",
      verifiedById: "supervisor-id",
      verifiedAt: new Date("2026-12-09T12:00:00.000Z"),
    });

    const result = await rejectAttendanceRecord(
      "supervisor-id",
      "attendance-id",
      "2026-12-08",
      { actorId: "supervisor-id" },
    );
    expect(result.verificationStatus).toBe("REJECTED");
    expect(mocks.tx.volunteerAttendance.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ verificationStatus: "REJECTED" }) }),
    );
  });

  it("blocks Volunteer Managers and repeated review decisions", async () => {
    mocks.loadAccessContext.mockResolvedValue({
      role: "VOLUNTEER_MANAGER",
      rolePermissions: ["volunteer:read"],
      areaIds: ["area-id"],
      branchIds: ["branch-id"],
    });
    await expect(
      verifyAttendanceRecord("manager-id", "attendance-id", "2026-12-08", { actorId: "manager-id" }),
    ).rejects.toMatchObject({ statusCode: 403 });

    mocks.loadAccessContext.mockResolvedValue({
      role: "FIELD_SUPERVISOR",
      rolePermissions: ["volunteer:read", "attendance:review"],
      areaIds: ["area-id"],
      branchIds: ["branch-id"],
    });
    mocks.prisma.volunteerAttendance.findUnique.mockResolvedValue({
      id: "attendance-id",
      activityDate: new Date("2026-12-08T00:00:00.000Z"),
      verificationStatus: "VERIFIED",
      assignment: { supervisorId: "supervisor-id", branchId: "branch-id", branch: { areaId: "area-id" } },
    });
    await expect(
      verifyAttendanceRecord("supervisor-id", "attendance-id", "2026-12-08", { actorId: "supervisor-id" }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});
