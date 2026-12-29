import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "../services/contracts/auth";

const identity: Identity = {
  id: "user-1",
  name: "Supervisor",
  email: "supervisor@example.test",
  grants: [
    { role: "VOLUNTEER_MANAGER", scope: { kind: "branch", id: "branch-1" } },
  ],
  accountState: "ACTIVE",
  mustChangePassword: false,
};
const backendRecord = {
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
const mocks = vi.hoisted(() => ({
  organization: vi.fn(),
  organizationWithMetadata: vi.fn(),
  organizationRaw: vi.fn(),
}));

vi.mock("../services/adapters/live-auth", () => ({
  authService: { restore: vi.fn(async () => identity) },
  client: mocks,
}));

import { assignmentService } from "../services/adapters/live-assignments";

describe("live volunteer assignment API contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.organizationWithMetadata.mockResolvedValue({
      data: [backendRecord],
      metadata: {
        pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
      },
    });
    mocks.organization.mockResolvedValue(backendRecord);
  });

  it("loads the backend path and maps pagination metadata", async () => {
    const result = await assignmentService.load(2, 20);
    expect(mocks.organizationWithMetadata).toHaveBeenCalledWith(
      "/api/volunteer-assignments?page=2&limit=20",
      "GET",
      undefined,
      undefined,
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 21,
      totalPages: 2,
    });
  });

  it("uses backend create, patch, complete, and terminate contracts", async () => {
    await assignmentService.create({
      volunteerId: "v",
      projectId: "p",
      branchId: "b",
      supervisorId: "s",
      startDate: "2026-01-01",
    });
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments",
      "POST",
      {
        volunteerId: "v",
        projectId: "p",
        branchId: "b",
        supervisorId: "s",
        startDate: "2026-01-01",
      },
      undefined,
    );

    await assignmentService.update({
      id: "assignment-1",
      supervisorId: "s",
      endDate: null,
    });
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments/assignment-1",
      "PATCH",
      { supervisorId: "s", endDate: null },
      undefined,
    );

    await assignmentService.complete("assignment-1");
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments/assignment-1/complete",
      "PATCH",
      undefined,
      undefined,
    );

    await assignmentService.terminate("assignment-1");
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments/assignment-1/terminate",
      "PATCH",
      {},
      undefined,
    );
    expect(
      mocks.organization.mock.calls.some((call) =>
        String(call[0]).includes("/impact"),
      ),
    ).toBe(false);
  });

  it("loads complete scoped directory options from dedicated endpoints", async () => {
    mocks.organization.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/projects")) {
        return {
          projects: [
            { id: "project-1", name: "Project One", status: "APPROVED" },
            { id: "project-draft", name: "Draft Project", status: "DRAFT" },
          ],
        };
      }
      if (path.startsWith("/api/volunteers/profiles")) {
        return {
          profiles: [
            {
              id: "volunteer-1",
              person: { firstName: "Aster", lastName: "Tesfaye" },
            },
          ],
        };
      }
      if (path === "/api/volunteer-assignments/facilities") {
        return {
          facilities: [
            {
              id: "facility-1",
              branchId: "branch-1",
              code: "HF-1",
              name: "Clinic One",
              status: "ACTIVE",
            },
          ],
        };
      }
      if (path === "/api/volunteer-assignments/supervisors") {
        return {
          supervisors: [
            {
              id: "supervisor-2",
              name: "Marta Bekele",
              branchIds: ["branch-1"],
              areaIds: [],
            },
          ],
        };
      }
      return backendRecord;
    });
    mocks.organizationRaw.mockResolvedValue([
      {
        id: "branch-1",
        areaId: "area-1",
        name: "Branch One",
        status: "ACTIVE",
      },
    ]);

    const result = await assignmentService.options();

    expect(result.facilities).toEqual([
      {
        id: "facility-1",
        branchId: "branch-1",
        name: "Clinic One",
        state: "ACTIVE",
      },
    ]);
    expect(result.supervisors).toEqual([
      {
        id: "supervisor-2",
        name: "Marta Bekele",
        branchIds: ["branch-1"],
        areaIds: [],
      },
    ]);
    expect(result.projects).toEqual([
      { id: "project-1", name: "Project One", status: "APPROVED" },
    ]);
    expect(result.branches).toEqual([
      {
        id: "branch-1",
        areaId: "area-1",
        name: "Branch One",
        state: "ACTIVE",
      },
    ]);
    expect(result.facilitiesAvailable).toBe(true);
    expect(result.supervisorsComplete).toBe(true);
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments/facilities",
      "GET",
      undefined,
      undefined,
    );
    expect(mocks.organization).toHaveBeenCalledWith(
      "/api/volunteer-assignments/supervisors",
      "GET",
      undefined,
      undefined,
    );
  });
});
