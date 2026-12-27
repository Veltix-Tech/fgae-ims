import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, loadAccessContext } = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    branch: { findMany: vi.fn() },
    volunteer: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    project: { findUnique: vi.fn() },
    volunteerAssignment: { findMany: vi.fn() },
    allowanceRequest: { findMany: vi.fn() },
  },
  loadAccessContext: vi.fn(),
}));

vi.mock("../../../src/config/db.js", () => ({ default: prisma }));
vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext,
}));

import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";
import {
  getMyAllowanceRequests,
  getMyVolunteerProfile,
  getVolunteerProfile,
  listVolunteerProfiles,
} from "../../../src/modules/volunteers/services/volunteer-profile.service.js";

const managerContext = {
  role: "FIELD_SUPERVISOR",
  rolePermissions: [PERMISSIONS.VOLUNTEER_READ],
  areaIds: ["area-1"],
  branchIds: [],
} as const;

const profile = {
  id: "volunteer-1",
  volunteerNumber: "VOL-2026-0001",
  person: { id: "person-1" },
  department: { id: "department-1", code: "VOL", name: "Volunteers" },
  application: {
    preferredBranch: { id: "branch-1", areaId: "area-1" },
  },
  assignments: [],
};

describe("volunteer profile service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadAccessContext.mockResolvedValue(managerContext);
    prisma.branch.findMany.mockResolvedValue([]);
    prisma.volunteer.findMany.mockResolvedValue([]);
    prisma.volunteer.count.mockResolvedValue(0);
    prisma.volunteerAssignment.findMany.mockResolvedValue([]);
    prisma.allowanceRequest.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
  });

  it("looks up the self profile from the authenticated user id", async () => {
    prisma.volunteer.findFirst.mockResolvedValue(profile);

    await getMyVolunteerProfile("user-1");

    expect(prisma.volunteer.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { person: { user: { id: "user-1", status: "ACTIVE" } } },
      }),
    );
    expect(prisma.volunteer.findFirst.mock.calls[0][0].where).not.toHaveProperty(
      "id",
    );
  });

  it("rejects a manager without volunteer-read permission", async () => {
    loadAccessContext.mockResolvedValue({
      ...managerContext,
      rolePermissions: [],
    });

    await expect(getVolunteerProfile("manager-1", "volunteer-1")).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(prisma.volunteer.findUnique).not.toHaveBeenCalled();
  });

  it("does not expose manager-restricted personal fields while keeping them self-only", async () => {
    prisma.volunteer.findUnique
      .mockResolvedValueOnce({
        application: {
          preferredBranch: { id: "branch-1", areaId: "area-1" },
        },
        assignments: [],
      })
      .mockResolvedValueOnce(profile);

    await getVolunteerProfile("manager-1", "volunteer-1");

    const managerSelect = prisma.volunteer.findUnique.mock.calls[1][0].select;
    expect(managerSelect.person.select).not.toHaveProperty("email");
    expect(managerSelect.person.select).not.toHaveProperty("dateOfBirth");

    prisma.volunteer.findFirst.mockResolvedValue(profile);
    await getMyVolunteerProfile("user-1");
    const selfSelect = prisma.volunteer.findFirst.mock.calls[0][0].select;
    expect(selfSelect.person.select).toHaveProperty("email", true);
    expect(selfSelect.person.select).toHaveProperty("dateOfBirth", true);
  });

  it("rejects missing registration relations without throwing a TypeError", async () => {
    prisma.volunteer.findUnique.mockResolvedValue({
      application: null,
      assignments: [],
    });

    await expect(getVolunteerProfile("manager-1", "volunteer-1")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("allows an in-scope active assignment even when registration branch is outside scope", async () => {
    prisma.volunteer.findUnique
      .mockResolvedValueOnce({
        application: {
          preferredBranch: { id: "outside-branch", areaId: "outside-area" },
        },
        assignments: [{ branch: { id: "assigned-branch", areaId: "area-1" } }],
      })
      .mockResolvedValueOnce(profile);

    await expect(getVolunteerProfile("manager-1", "volunteer-1")).resolves.toEqual(
      profile,
    );
  });

  it("rejects a volunteer outside both registration and active-assignment scope", async () => {
    prisma.volunteer.findUnique.mockResolvedValue({
      application: {
        preferredBranch: { id: "outside-branch", areaId: "outside-area" },
      },
      assignments: [],
    });

    await expect(getVolunteerProfile("manager-1", "volunteer-1")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects conflicting project and unassigned filters instead of overwriting one", async () => {
    loadAccessContext.mockResolvedValue({
      role: "SUPER_ADMIN",
      rolePermissions: [],
      areaIds: [],
      branchIds: [],
    });

    await expect(
      listVolunteerProfiles("admin-1", {
        projectId: "project-1",
        unassignedOnly: true,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.volunteer.findMany).not.toHaveBeenCalled();
  });

  it("applies search, pagination, and active project filtering together", async () => {
    loadAccessContext.mockResolvedValue({
      role: "SUPER_ADMIN",
      rolePermissions: [],
      areaIds: [],
      branchIds: [],
    });

    await listVolunteerProfiles("admin-1", {
      page: 2,
      limit: 10,
      search: "Aster",
      projectId: "project-1",
    });

    const query = prisma.volunteer.findMany.mock.calls[0][0];
    expect(query.skip).toBe(10);
    expect(query.take).toBe(10);
    expect(query.where.assignments).toEqual({
      some: { projectId: "project-1", status: "ACTIVE" },
    });
    expect(query.where.person.is.OR).toEqual(
      expect.arrayContaining([
        { firstName: { contains: "Aster", mode: "insensitive" } },
      ]),
    );
  });

  it("restricts allowance visibility to the authenticated volunteer", async () => {
    prisma.volunteer.findFirst.mockResolvedValue({ id: "volunteer-1" });

    await getMyAllowanceRequests("user-1");

    expect(prisma.allowanceRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { volunteerId: "volunteer-1", requestedById: "user-1" },
      }),
    );
  });
});
