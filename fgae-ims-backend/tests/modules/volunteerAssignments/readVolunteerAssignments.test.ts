import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAccessContext: vi.fn(),
  volunteerAssignment: {
    findMany: vi.fn(),
    count: vi.fn(),
    findFirst: vi.fn(),
  },
  project: { findUnique: vi.fn() },
  branch: { findFirst: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  healthFacility: { findMany: vi.fn() },
}));

vi.mock("../../../src/config/db.js", () => ({
  default: {
    volunteerAssignment: mocks.volunteerAssignment,
    project: mocks.project,
    branch: mocks.branch,
    user: mocks.user,
    healthFacility: mocks.healthFacility,
  },
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mocks.loadAccessContext,
}));

import {
  getProjectVolunteerAssignments,
  getSupervisorVolunteerAssignments,
  getVolunteerAssignmentById,
  getVolunteerAssignments,
  getVolunteerAssignmentFacilities,
  getVolunteerAssignmentSupervisors,
} from "../../../src/modules/volunteerAssignments/volunteerAssignments.service.js";
import {
  assignmentIdParamSchema,
  listVolunteerAssignmentsQuerySchema,
  relatedAssignmentsQuerySchema,
} from "../../../src/modules/volunteerAssignments/volunteerAssignments.schema.js";

describe("read volunteer assignments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAccessContext.mockResolvedValue({
      role: "BRANCH_MANAGER",
      rolePermissions: ["volunteer:read"],
      areaIds: [],
      branchIds: ["branch-id"],
    });
    mocks.volunteerAssignment.findMany.mockResolvedValue([]);
    mocks.volunteerAssignment.count.mockResolvedValue(0);
    mocks.volunteerAssignment.findFirst.mockResolvedValue({
      id: "assignment-id",
    });
    mocks.project.findUnique.mockResolvedValue({
      id: "project-id",
      areaId: "area-id",
    });
    mocks.branch.findFirst.mockResolvedValue({ id: "branch-id" });
    mocks.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "FIELD_SUPERVISOR" } }],
      assignments: [{ areaId: "area-id", branchId: null }],
    });
    mocks.healthFacility.findMany.mockResolvedValue([]);
    mocks.user.findMany.mockResolvedValue([]);
  });

  it("validates deployment IDs", () => {
    expect(
      assignmentIdParamSchema.safeParse({ id: "not-a-uuid" }).success,
    ).toBe(false);
  });

  it("lists only active facilities in the actor's branch or area scope", async () => {
    await getVolunteerAssignmentFacilities("actor-id");

    expect(mocks.healthFacility.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "ACTIVE",
          branch: {
            status: "ACTIVE",
            OR: [{ id: { in: ["branch-id"] } }, { areaId: { in: [] } }],
          },
        },
        select: expect.objectContaining({
          id: true,
          branchId: true,
          code: true,
          name: true,
          status: true,
        }),
      }),
    );
  });

  it("lists active Field Supervisors with exactly one active role and scoped assignments", async () => {
    await getVolunteerAssignmentSupervisors("actor-id");

    expect(mocks.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "ACTIVE",
          roleAssignments: {
            some: {
              revokedAt: null,
              role: { code: "FIELD_SUPERVISOR" },
            },
          },
          assignments: {
            some: {
              revokedAt: null,
              OR: [{ branchId: { in: ["branch-id"] } }, { areaId: { in: [] } }],
            },
          },
        },
      }),
    );
  });

  it("applies pagination, filters, and organizational scope to all deployments", async () => {
    mocks.volunteerAssignment.count.mockResolvedValue(25);
    const query = listVolunteerAssignmentsQuerySchema.parse({
      page: "2",
      limit: "10",
      volunteerId: "550e8400-e29b-41d4-a716-446655440004",
      projectId: "550e8400-e29b-41d4-a716-446655440000",
      branchId: "550e8400-e29b-41d4-a716-446655440005",
      healthFacilityId: "550e8400-e29b-41d4-a716-446655440006",
      supervisorId: "550e8400-e29b-41d4-a716-446655440007",
      status: "ACTIVE",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    });

    const result = await getVolunteerAssignments("actor-id", query);

    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
    expect(mocks.volunteerAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId: query.projectId,
          volunteerId: query.volunteerId,
          branchId: query.branchId,
          healthFacilityId: query.healthFacilityId,
          supervisorId: query.supervisorId,
          status: "ACTIVE",
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          endDate: new Date("2026-01-31T00:00:00.000Z"),
          OR: [{ branchId: { in: ["branch-id"] } }],
        }),
        skip: 10,
        take: 10,
      }),
    );
    expect(mocks.volunteerAssignment.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId: query.projectId,
          status: "ACTIVE",
          OR: [{ branchId: { in: ["branch-id"] } }],
        }),
      }),
    );
  });

  it("returns 404 for an assignment outside the user's scope", async () => {
    mocks.volunteerAssignment.findFirst.mockResolvedValue(null);

    await expect(
      getVolunteerAssignmentById("actor-id", "assignment-id"),
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(mocks.volunteerAssignment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "assignment-id",
          OR: [{ branchId: { in: ["branch-id"] } }],
        },
      }),
    );
  });

  it("retrieves a deployment within the user's scope", async () => {
    await getVolunteerAssignmentById("actor-id", "assignment-id");

    const include =
      mocks.volunteerAssignment.findFirst.mock.calls[0]?.[0].include;
    expect(include.volunteer.select.person.select).toEqual({
      id: true,
      firstName: true,
      lastName: true,
    });
    expect(include.volunteer.select.person.select).not.toHaveProperty("email");
    expect(include.supervisor.select).toEqual({
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
    });

    expect(mocks.volunteerAssignment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "assignment-id",
          OR: [{ branchId: { in: ["branch-id"] } }],
        },
        include: expect.any(Object),
      }),
    );
  });

  it("returns scoped deployments for a project and supports status pagination", async () => {
    const query = relatedAssignmentsQuerySchema.parse({
      page: "1",
      limit: "5",
      status: "COMPLETED",
    });

    await getProjectVolunteerAssignments("actor-id", "project-id", query);

    expect(mocks.volunteerAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          projectId: "project-id",
          OR: [{ branchId: { in: ["branch-id"] } }],
          status: "COMPLETED",
        },
        skip: 0,
        take: 5,
      }),
    );
  });

  it("rejects project queries when the project is outside scope", async () => {
    mocks.project.findUnique.mockResolvedValue({
      id: "project-id",
      areaId: "another-area",
    });
    mocks.branch.findFirst.mockResolvedValue(null);

    await expect(
      getProjectVolunteerAssignments(
        "actor-id",
        "project-id",
        relatedAssignmentsQuerySchema.parse({}),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.volunteerAssignment.findMany).not.toHaveBeenCalled();
  });

  it("returns only scoped deployments for an eligible supervisor", async () => {
    await getSupervisorVolunteerAssignments(
      "actor-id",
      "supervisor-id",
      relatedAssignmentsQuerySchema.parse({ status: "ACTIVE" }),
    );

    expect(mocks.volunteerAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          supervisorId: "supervisor-id",
          OR: [{ branchId: { in: ["branch-id"] } }],
          status: "ACTIVE",
        },
      }),
    );
  });

  it("does not return deployments for an ineligible supervisor", async () => {
    mocks.user.findUnique.mockResolvedValue({
      status: "INACTIVE",
      roleAssignments: [{ role: { code: "FIELD_SUPERVISOR" } }],
      assignments: [{ areaId: "area-id", branchId: null }],
    });

    await expect(
      getSupervisorVolunteerAssignments(
        "actor-id",
        "supervisor-id",
        relatedAssignmentsQuerySchema.parse({}),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.volunteerAssignment.findMany).not.toHaveBeenCalled();
  });

  it("does not treat a supervisor without organizational access as eligible", async () => {
    mocks.user.findUnique.mockResolvedValue({
      status: "ACTIVE",
      roleAssignments: [{ role: { code: "FIELD_SUPERVISOR" } }],
      assignments: [{ areaId: null, branchId: null }],
    });

    await expect(
      getSupervisorVolunteerAssignments(
        "actor-id",
        "supervisor-id",
        relatedAssignmentsQuerySchema.parse({}),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.volunteerAssignment.findMany).not.toHaveBeenCalled();
  });
});
