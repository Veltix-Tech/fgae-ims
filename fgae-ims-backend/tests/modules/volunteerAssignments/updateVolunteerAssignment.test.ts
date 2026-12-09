import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  loadAccessContext: vi.fn(),
  tx: {
    volunteerAssignment: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
    project: { findUnique: vi.fn() },
    branch: { findUnique: vi.fn() },
    healthFacility: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("../../../src/config/db.js", () => ({
  default: { $transaction: mocks.transaction },
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mocks.loadAccessContext,
}));

import {
  completeVolunteerAssignment,
  terminateVolunteerAssignment,
  updateVolunteerAssignment,
} from "../../../src/modules/volunteerAssignments/volunteerAssignments.service.js";
import {
  terminateVolunteerAssignmentBodySchema,
  updateVolunteerAssignmentSchema,
} from "../../../src/modules/volunteerAssignments/volunteerAssignments.schema.js";

const actorMetadata = { actorId: "actor-id" };
const activeAssignment = {
  id: "assignment-id",
  projectId: "project-id",
  branchId: "branch-id",
  healthFacilityId: "facility-id",
  supervisorId: "supervisor-id",
  startDate: new Date("2026-01-01T00:00:00.000Z"),
  endDate: new Date("2026-12-31T00:00:00.000Z"),
  status: "ACTIVE",
};

describe("update and end volunteer assignments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(
      async (callback: (tx: typeof mocks.tx) => unknown) =>
        callback(mocks.tx),
    );
    mocks.loadAccessContext.mockResolvedValue({
      role: "VOLUNTEER_MANAGER",
      rolePermissions: ["volunteer:update"],
      areaIds: ["area-id"],
      branchIds: [],
    });
    mocks.tx.volunteerAssignment.findFirst.mockResolvedValue(
      activeAssignment,
    );
    mocks.tx.volunteerAssignment.updateMany.mockResolvedValue({
      count: 1,
    });
    mocks.tx.volunteerAssignment.findUnique.mockResolvedValue({
      ...activeAssignment,
      supervisor: { id: "supervisor-id" },
    });
    mocks.tx.project.findUnique.mockResolvedValue({
      id: "project-id",
      areaId: "area-id",
    });
    mocks.tx.branch.findUnique.mockResolvedValue({
      id: "branch-id",
      areaId: "area-id",
      status: "ACTIVE",
    });
    mocks.tx.healthFacility.findUnique.mockResolvedValue({
      id: "facility-id",
      branchId: "branch-id",
      status: "ACTIVE",
    });
    mocks.tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "FIELD_SUPERVISOR" } }],
      assignments: [{ areaId: "area-id", branchId: null }],
    });
    mocks.tx.auditLog.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("updates permitted fields on an active deployment", async () => {
    const input = updateVolunteerAssignmentSchema.parse({
      supervisorId: "550e8400-e29b-41d4-a716-446655440002",
      endDate: "2026-11-30",
    });

    await updateVolunteerAssignment(
      "actor-id",
      "assignment-id",
      input,
      actorMetadata,
    );

    expect(mocks.tx.volunteerAssignment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "assignment-id",
          status: "ACTIVE",
        }),
        data: {
          supervisorId: "550e8400-e29b-41d4-a716-446655440002",
          endDate: new Date("2026-11-30T00:00:00.000Z"),
        },
      }),
    );
  });

  it("prevents changing completed deployments", async () => {
    mocks.tx.volunteerAssignment.findFirst.mockResolvedValue({
      ...activeAssignment,
      status: "COMPLETED",
    });

    await expect(
      updateVolunteerAssignment(
        "actor-id",
        "assignment-id",
        updateVolunteerAssignmentSchema.parse({
          supervisorId: "550e8400-e29b-41d4-a716-446655440002",
        }),
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a branch change that leaves the facility at the old branch", async () => {
    mocks.tx.branch.findUnique.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440003",
      areaId: "area-id",
      status: "ACTIVE",
    });

    await expect(
      updateVolunteerAssignment(
        "actor-id",
        "assignment-id",
        updateVolunteerAssignmentSchema.parse({
          branchId: "550e8400-e29b-41d4-a716-446655440003",
        }),
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an updated end date before the existing start date", async () => {
    await expect(
      updateVolunteerAssignment(
        "actor-id",
        "assignment-id",
        updateVolunteerAssignmentSchema.parse({
          endDate: "2025-12-31",
        }),
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("prevents updates outside the requester's organizational scope", async () => {
    mocks.loadAccessContext.mockResolvedValue({
      role: "VOLUNTEER_MANAGER",
      rolePermissions: ["volunteer:update"],
      areaIds: ["another-area"],
      branchIds: [],
    });
    mocks.tx.volunteerAssignment.findFirst.mockResolvedValue(null);

    await expect(
      updateVolunteerAssignment(
        "actor-id",
        "assignment-id",
        updateVolunteerAssignmentSchema.parse({
          startDate: "2026-02-01",
        }),
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("completes an active deployment using Ethiopia's current date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T22:00:00.000Z"));

    await completeVolunteerAssignment(
      "actor-id",
      "assignment-id",
      actorMetadata,
    );

    expect(mocks.tx.volunteerAssignment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: "COMPLETED",
          endDate: new Date("2026-12-04T00:00:00.000Z"),
        },
      }),
    );
  });

  it("rejects completion of a terminated deployment", async () => {
    mocks.tx.volunteerAssignment.findFirst.mockResolvedValue({
      ...activeAssignment,
      status: "TERMINATED",
    });

    await expect(
      completeVolunteerAssignment(
        "actor-id",
        "assignment-id",
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("rejects completion of an already completed deployment", async () => {
    mocks.tx.volunteerAssignment.findFirst.mockResolvedValue({
      ...activeAssignment,
      status: "COMPLETED",
    });

    await expect(
      completeVolunteerAssignment(
        "actor-id",
        "assignment-id",
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("terminates an active deployment and records the local actual end date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T22:00:00.000Z"));

    await terminateVolunteerAssignment(
      "actor-id",
      "assignment-id",
      actorMetadata,
    );

    expect(mocks.tx.volunteerAssignment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: "TERMINATED",
          endDate: new Date("2026-12-04T00:00:00.000Z"),
        },
      }),
    );
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "VOLUNTEER_ASSIGNMENT_TERMINATED",
      }),
    });
  });

  it("does not accept an unpersistable termination reason", () => {
    expect(
      terminateVolunteerAssignmentBodySchema.safeParse(undefined).success,
    ).toBe(true);
    expect(
      terminateVolunteerAssignmentBodySchema.safeParse({
        reason: "No longer available",
      }).success,
    ).toBe(false);
  });
});
