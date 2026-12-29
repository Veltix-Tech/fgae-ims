import { describe, expect, it } from "vitest";
import type { Identity } from "../services/contracts/auth";
import {
  canReadAssignments,
  canScheduleAssignments,
  mapAssignmentDetail,
  mapAssignmentList,
  validateAssignmentCreate,
  validateAssignmentUpdate,
} from "../services/contracts/assignments";

const identity = (
  role: Identity["grants"][number]["role"],
  scope: Identity["grants"][number]["scope"] = { kind: "global", id: "global" },
): Identity => ({
  id: "user-1",
  name: "Test user",
  email: "test@example.test",
  grants: [{ role, scope }],
  accountState: "ACTIVE",
  mustChangePassword: false,
});

const record = {
  id: "assignment-1",
  volunteerId: "volunteer-1",
  volunteer: {
    volunteerNumber: "V-1",
    person: { firstName: "Aster", lastName: "Tesfaye" },
  },
  projectId: "project-1",
  project: { name: "Project One", status: "APPROVED", areaId: "area-1" },
  branchId: "branch-1",
  branch: { code: "BR-1", name: "Branch One", areaId: "area-1" },
  healthFacilityId: null,
  healthFacility: null,
  supervisorId: "supervisor-1",
  supervisor: { firstName: "Marta", lastName: "Bekele" },
  startDate: "2026-01-01",
  endDate: null,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("volunteer assignment permissions and mapping", () => {
  it("matches backend read roles and excludes project managers and volunteers", () => {
    expect(canReadAssignments(identity("SUPER_ADMIN"))).toBe(true);
    expect(
      canReadAssignments(
        identity("VOLUNTEER_MANAGER", { kind: "branch", id: "branch-1" }),
      ),
    ).toBe(true);
    expect(
      canReadAssignments(
        identity("AREA_MANAGER", { kind: "area", id: "area-1" }),
      ),
    ).toBe(true);
    expect(
      canReadAssignments(
        identity("PROJECT_MANAGER", { kind: "project", id: "project-1" }),
      ),
    ).toBe(false);
    expect(
      canReadAssignments(identity("VOLUNTEER", { kind: "self", id: "user-1" })),
    ).toBe(false);
  });

  it("allows writes only to super admins, volunteer managers, and field supervisors", () => {
    expect(canScheduleAssignments(identity("SUPER_ADMIN"))).toBe(true);
    expect(
      canScheduleAssignments(
        identity("VOLUNTEER_MANAGER", { kind: "area", id: "area-1" }),
      ),
    ).toBe(true);
    expect(
      canScheduleAssignments(
        identity("FIELD_SUPERVISOR", { kind: "branch", id: "branch-1" }),
      ),
    ).toBe(true);
    expect(
      canScheduleAssignments(
        identity("AREA_MANAGER", { kind: "area", id: "area-1" }),
      ),
    ).toBe(false);
  });

  it("maps nested backend records and pagination metadata", () => {
    const result = mapAssignmentList(
      [record],
      identity("BRANCH_MANAGER", { kind: "branch", id: "branch-1" }),
      { pagination: { page: 2, limit: 10, total: 11, totalPages: 2 } },
    );
    expect(result.records[0]).toMatchObject({
      volunteerName: "Aster Tesfaye",
      projectName: "Project One",
      branchName: "Branch One",
      supervisorName: "Marta Bekele",
      state: "ACTIVE",
    });
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 11,
      totalPages: 2,
    });
    expect(
      mapAssignmentDetail(
        record,
        identity("BRANCH_MANAGER", { kind: "branch", id: "branch-1" }),
      ).record.id,
    ).toBe("assignment-1");
  });

  it("validates only backend create and update fields", () => {
    expect(
      validateAssignmentCreate({
        volunteerId: "v",
        projectId: "p",
        branchId: "b",
        supervisorId: "s",
        startDate: "2026-01-01",
      }),
    ).toEqual({
      volunteerId: "v",
      projectId: "p",
      branchId: "b",
      supervisorId: "s",
      startDate: "2026-01-01",
    });
    expect(
      validateAssignmentUpdate({ id: "a", supervisorId: "s", endDate: null }),
    ).toEqual({ id: "a", supervisorId: "s", endDate: null });
    expect(() =>
      validateAssignmentCreate({
        volunteerId: "",
        projectId: "p",
        branchId: "b",
        supervisorId: "s",
        startDate: "2026-01-01",
      }),
    ).toThrow();
  });
});
