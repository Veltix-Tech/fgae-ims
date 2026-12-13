import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => {
  const prisma: Record<string, any> = {
    project: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  prisma.$transaction.mockImplementation((operations: any) =>
    Array.isArray(operations) ? Promise.all(operations) : operations(prisma),
  );

  return { mockPrisma: prisma };
});

vi.mock("../../../src/config/db.js", () => ({
  default: mockPrisma,
}));

import repository from "../../../src/modules/projects/projects.prisma.repository.js";

describe("Project Prisma repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a project with nested tasks", async () => {
    mockPrisma.project.create.mockResolvedValue({ id: "project-1" });

    await repository.create({
      programId: "11111111-1111-4111-8111-111111111111",
      areaId: "22222222-2222-4222-8222-222222222222",
      createdById: "33333333-3333-4333-8333-333333333333",
      name: "Test project",
      startDate: "2026-12-01",
      tasks: [{ title: "First task" }],
    });

    expect(mockPrisma.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Test project",
          tasks: {
            create: [expect.objectContaining({ title: "First task" })],
          },
        }),
      }),
    );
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

  it("restricts ordinary users to their assigned areas", async () => {
    mockPrisma.project.findMany.mockResolvedValue([]);
    mockPrisma.project.count.mockResolvedValue(0);

    await repository.list(
      { page: 1, limit: 10 },
      { id: "manager-1", areaIds: ["area-1"], isSuperAdmin: false },
    );

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{ areaId: { in: ["area-1"] } }],
        },
      }),
    );
  });

  it("allows Super Admin to list projects across all areas", async () => {
    mockPrisma.project.findMany.mockResolvedValue([]);
    mockPrisma.project.count.mockResolvedValue(0);

    await repository.list(
      { page: 1, limit: 10 },
      { id: "admin-1", areaIds: [], isSuperAdmin: true },
    );

    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [] },
      }),
    );
  });

  it("submits a project", async () => {
    mockPrisma.project.update.mockResolvedValue({ status: "SUBMITTED" });

    await repository.submit("project-1", new Date());

    expect(mockPrisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "project-1" },
        data: expect.objectContaining({ status: "SUBMITTED" }),
      }),
    );
  });

  it("records project approval", async () => {
    mockPrisma.project.update.mockResolvedValue({ status: "APPROVED" });

    await repository.review("project-1", {
      status: "APPROVED",
      reviewedById: "manager-1",
      reviewedAt: new Date(),
    });

    expect(mockPrisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "APPROVED",
          reviewedById: "manager-1",
        }),
      }),
    );
  });
});
