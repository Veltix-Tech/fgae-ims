import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  loadAccessContext: vi.fn(),
  tx: {
    volunteer: { findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    branch: { findUnique: vi.fn() },
    healthFacility: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    volunteerAssignment: { create: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("../../../src/config/db.js", () => ({
  default: { $transaction: mocks.transaction },
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mocks.loadAccessContext,
}));

import { createVolunteerAssignment } from "../../../src/modules/volunteerAssignments/volunteerAssignments.service.js";
import { createVolunteerAssignmentSchema } from "../../../src/modules/volunteerAssignments/volunteerAssignments.schema.js";

const input = {
  volunteerId: "volunteer-id",
  projectId: "project-id",
  branchId: "branch-id",
  supervisorId: "supervisor-id",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

const actorMetadata = {
  actorId: "actor-id",
  ipAddress: "127.0.0.1",
  userAgent: "test-agent",
};

describe("create volunteer assignment", () => {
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
    mocks.tx.volunteer.findUnique.mockResolvedValue({ id: input.volunteerId });
    mocks.tx.project.findUnique.mockResolvedValue({
      id: input.projectId,
      areaId: "area-id",
      status: "ACTIVE",
    });
    mocks.tx.branch.findUnique.mockResolvedValue({
      id: input.branchId,
      areaId: "area-id",
      status: "ACTIVE",
    });
    mocks.tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [
        { role: { code: "FIELD_SUPERVISOR" } },
      ],
      assignments: [{ areaId: "area-id", branchId: null }],
    });
    mocks.tx.volunteerAssignment.create.mockResolvedValue({
      id: "assignment-id",
      status: "ACTIVE",
    });
    mocks.tx.auditLog.create.mockResolvedValue({});
  });

  it("creates an active deployment and writes an audit record", async () => {
    const result = await createVolunteerAssignment(input, actorMetadata);

    expect(result).toEqual({
      id: "assignment-id",
      status: "ACTIVE",
    });
    expect(mocks.tx.volunteerAssignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          volunteerId: input.volunteerId,
          projectId: input.projectId,
          branchId: input.branchId,
          supervisorId: input.supervisorId,
          startDate: new Date("2026-12-01T00:00:00.000Z"),
          endDate: new Date("2026-12-31T00:00:00.000Z"),
          status: "ACTIVE",
        }),
        include: expect.any(Object),
      }),
    );
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: actorMetadata.actorId,
        action: "VOLUNTEER_ASSIGNMENT_CREATED",
        entityType: "VOLUNTEER_ASSIGNMENT",
        entityId: "assignment-id",
      }),
    });
  });

  it("allows deployments without a facility or planned end date", async () => {
    const { endDate: _endDate, ...inputWithoutEndDate } = input;

    await createVolunteerAssignment(
      inputWithoutEndDate,
      actorMetadata,
    );

    expect(mocks.tx.volunteerAssignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          healthFacilityId: null,
          endDate: null,
        }),
      }),
    );
  });

  it("rejects an unknown volunteer", async () => {
    mocks.tx.volunteer.findUnique.mockResolvedValue(null);

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects an inactive project", async () => {
    mocks.tx.project.findUnique.mockResolvedValue({
      id: input.projectId,
      areaId: "area-id",
      status: "DRAFT",
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a project that does not exist", async () => {
    mocks.tx.project.findUnique.mockResolvedValue(null);

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects an inactive branch", async () => {
    mocks.tx.branch.findUnique.mockResolvedValue({
      id: input.branchId,
      areaId: "area-id",
      status: "INACTIVE",
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a branch that does not exist", async () => {
    mocks.tx.branch.findUnique.mockResolvedValue(null);

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a branch in another project area", async () => {
    mocks.tx.branch.findUnique.mockResolvedValue({
      id: input.branchId,
      areaId: "another-area",
      status: "ACTIVE",
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a branch outside the requester's scope", async () => {
    mocks.loadAccessContext.mockResolvedValue({
      role: "VOLUNTEER_MANAGER",
      rolePermissions: ["volunteer:update"],
      areaIds: ["another-area"],
      branchIds: [],
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a facility assigned to another branch", async () => {
    mocks.tx.healthFacility.findUnique.mockResolvedValue({
      id: "facility-id",
      branchId: "another-branch",
      status: "ACTIVE",
    });

    await expect(
      createVolunteerAssignment(
        { ...input, healthFacilityId: "facility-id" },
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a missing or inactive facility", async () => {
    mocks.tx.healthFacility.findUnique.mockResolvedValue(null);
    await expect(
      createVolunteerAssignment(
        { ...input, healthFacilityId: "facility-id" },
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    mocks.tx.healthFacility.findUnique.mockResolvedValue({
      id: "facility-id",
      branchId: input.branchId,
      status: "INACTIVE",
    });
    await expect(
      createVolunteerAssignment(
        { ...input, healthFacilityId: "facility-id" },
        actorMetadata,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a supervisor without the required active role", async () => {
    mocks.tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "PROJECT_MANAGER" } }],
      assignments: [{ areaId: "area-id", branchId: null }],
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a missing or inactive supervisor", async () => {
    mocks.tx.user.findUnique.mockResolvedValue(null);
    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });

    mocks.tx.user.findUnique.mockResolvedValue({
      status: "INACTIVE",
      roleAssignments: [
        { role: { code: "FIELD_SUPERVISOR" } },
      ],
      assignments: [{ areaId: "area-id", branchId: null }],
    });
    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects a supervisor without access to the selected area", async () => {
    mocks.tx.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [
        { role: { code: "FIELD_SUPERVISOR" } },
      ],
      assignments: [{ areaId: "another-area", branchId: null }],
    });

    await expect(
      createVolunteerAssignment(input, actorMetadata),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.tx.volunteerAssignment.create).not.toHaveBeenCalled();
  });

  it("rejects end dates before start dates during schema validation", () => {
    const result = createVolunteerAssignmentSchema.safeParse({
      ...input,
      endDate: "2026-11-30",
    });

    expect(result.success).toBe(false);
  });

  it("rejects malformed calendar dates", () => {
    const result = createVolunteerAssignmentSchema.safeParse({
      ...input,
      startDate: "2026-02-30",
    });

    expect(result.success).toBe(false);
  });
});
