import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockAudit } = vi.hoisted(() => {
  const prisma: Record<string, any> = {
    project: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    branch: { findUnique: vi.fn() },
    department: { count: vi.fn() },
    $transaction: vi.fn(),
  };

  prisma.$transaction.mockImplementation((operations: any) =>
    Array.isArray(operations) ? Promise.all(operations) : operations(prisma),
  );

  return { mockPrisma: prisma, mockAudit: vi.fn() };
});

vi.mock("../../../src/config/db.js", () => ({ default: mockPrisma }));
vi.mock("../../../src/utils/audit.js", () => ({ createAuditLog: mockAudit }));

import { prismaProjectRepository as repository } from "../../../src/modules/projects/prismaProjects.repository.js";
import type { ProjectActor } from "../../../src/modules/projects/projects.repository.js";

const audit = { actorId: "user-1" };

const actor = (overrides: Partial<ProjectActor> = {}): ProjectActor => ({
  id: "user-1",
  role: "PROJECT_MANAGER",
  areaIds: ["area-1"],
  branchIds: ["branch-1"],
  isSuperAdmin: false,
  ...overrides,
});

describe("Project Prisma repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.department.count.mockResolvedValue(1);
    mockPrisma.project.findMany.mockResolvedValue([]);
    mockPrisma.project.count.mockResolvedValue(0);
  });

  it("creates a project in its branch with its tasks and an audit entry", async () => {
    mockPrisma.project.create.mockResolvedValue({
      id: "project-1",
      status: "DRAFT",
      tasks: [{ id: "task-1" }],
    });

    await repository.create(
      {
        programId: "11111111-1111-4111-8111-111111111111",
        areaId: "22222222-2222-4222-8222-222222222222",
        branchId: "44444444-4444-4444-8444-444444444444",
        createdById: "33333333-3333-4333-8333-333333333333",
        name: "Test project",
        startDate: "2026-12-01",
        tasks: [
          {
            departmentId: "55555555-5555-4555-8555-555555555555",
            title: "First task",
            priority: "MEDIUM",
          },
        ],
      },
      audit,
    );

    expect(mockPrisma.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Test project",
          branchId: "44444444-4444-4444-8444-444444444444",
          areaId: "22222222-2222-4222-8222-222222222222",
          tasks: {
            create: [expect.objectContaining({ title: "First task" })],
          },
        }),
      }),
    );
    expect(mockAudit).toHaveBeenCalled();
  });

  it("rejects a task whose department is not active", async () => {
    mockPrisma.department.count.mockResolvedValue(0);

    await expect(
      repository.create(
        {
          programId: "11111111-1111-4111-8111-111111111111",
          areaId: "22222222-2222-4222-8222-222222222222",
          branchId: "44444444-4444-4444-8444-444444444444",
          createdById: "33333333-3333-4333-8333-333333333333",
          name: "Test project",
          startDate: "2026-12-01",
          tasks: [
            {
              departmentId: "55555555-5555-4555-8555-555555555555",
              title: "First task",
              priority: "MEDIUM",
            },
          ],
        },
        audit,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mockPrisma.project.create).not.toHaveBeenCalled();
  });

  it("retrieves a project with its related data", async () => {
    mockPrisma.project.findUnique.mockResolvedValue({ id: "project-1" });

    const result = await repository.findById("project-1");

    expect(result).toEqual({ id: "project-1" });
    expect(mockPrisma.project.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "project-1" },
        include: expect.any(Object),
      }),
    );
  });

  it("looks up a branch with its area and status", async () => {
    mockPrisma.branch.findUnique.mockResolvedValue({
      id: "branch-1",
      areaId: "area-1",
      status: "ACTIVE",
    });

    await repository.findBranchById("branch-1");

    expect(mockPrisma.branch.findUnique).toHaveBeenCalledWith({
      where: { id: "branch-1" },
      select: { id: true, areaId: true, status: true },
    });
  });

  it("limits a Project Manager's list to their own branches", async () => {
    await repository.list({ page: 1, limit: 10 }, actor());

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ OR: [{ branchId: { in: ["branch-1"] } }] }] },
      }),
    );
  });

  it("does not let an areaId filter widen a Project Manager's scope", async () => {
    await repository.list({ page: 1, limit: 10, areaId: "area-2" }, actor());

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { OR: [{ branchId: { in: ["branch-1"] } }] },
            { areaId: "area-2" },
          ],
        },
      }),
    );
  });

  it("lets an Area Manager list the projects of their whole area", async () => {
    await repository.list(
      { page: 1, limit: 10 },
      actor({ role: "AREA_MANAGER", branchIds: [] }),
    );

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ OR: [{ areaId: { in: ["area-1"] } }] }] },
      }),
    );
  });

  it("applies no scope filter for Super Admin", async () => {
    await repository.list(
      { page: 1, limit: 10 },
      actor({ role: "SUPER_ADMIN", areaIds: [], branchIds: [], isSuperAdmin: true }),
    );

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { AND: [{}] } }),
    );
  });

  it("returns nothing to a user with no branch or area", async () => {
    await repository.list(
      { page: 1, limit: 10 },
      actor({ areaIds: [], branchIds: [] }),
    );

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ id: { in: [] } }] },
      }),
    );
  });

  it("submits a project and writes an audit entry", async () => {
    mockPrisma.project.update.mockResolvedValue({
      id: "project-1",
      status: "SUBMITTED",
    });
    const submittedAt = new Date("2026-12-01T00:00:00.000Z");

    await repository.submit("project-1", submittedAt, audit);

    expect(mockPrisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "project-1" },
        data: { status: "SUBMITTED", submittedAt },
      }),
    );
    expect(mockAudit).toHaveBeenCalled();
  });

  it("records who rejected a project and why", async () => {
    mockPrisma.project.update.mockResolvedValue({
      id: "project-1",
      status: "REJECTED",
    });
    const reviewedAt = new Date("2026-12-02T00:00:00.000Z");

    await repository.review(
      "project-1",
      {
        status: "REJECTED",
        reviewedById: "reviewer-1",
        reviewedAt,
        rejectionReason: "The timeline is missing",
      },
      audit,
    );

    expect(mockPrisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: "REJECTED",
          reviewedById: "reviewer-1",
          reviewedAt,
          rejectionReason: "The timeline is missing",
        },
      }),
    );
    expect(mockAudit).toHaveBeenCalled();
  });
});