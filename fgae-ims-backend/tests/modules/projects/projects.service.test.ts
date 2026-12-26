import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockLoadAccessContext } = vi.hoisted(() => ({
  mockLoadAccessContext: vi.fn(),
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mockLoadAccessContext,
}));

import { createProjectService } from "../../../src/modules/projects/projects.service.js";

describe("Project service", () => {
  const repository = {
    create: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    list: vi.fn(),
    submit: vi.fn(),
    review: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    listTasks: vi.fn(),
  };

  const audit = {
    actorId: "user-1",
    request: {} as never,
  };

  const service = createProjectService(repository);

  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadAccessContext.mockResolvedValue({
      role: "PROJECT_MANAGER",
      areaIds: ["area-1"],
      branchIds: [],
      rolePermissions: [],
    });
    repository.findById.mockResolvedValue({
      id: "project-1",
      areaId: "area-1",
      status: "DRAFT",
    });
  });

  it("creates a project in the actor's area", async () => {
    repository.create.mockResolvedValue({ id: "project-1" });

    await service.create(
      "user-1",
      {
        programId: "11111111-1111-4111-8111-111111111111",
        areaId: "area-1",
        name: "Test project",
        startDate: "2026-12-01",
        tasks: [
          {
            departmentId: "department-1",
            title: "First task",
            priority: "MEDIUM",
          },
        ],
      },
      audit,
    );

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ createdById: "user-1" }),
      audit,
    );
  });

  it("rejects project creation outside the actor's area", async () => {
    await expect(
      service.create(
        "user-1",
        {
          programId: "11111111-1111-4111-8111-111111111111",
          areaId: "area-2",
          name: "Test project",
          startDate: "2026-12-01",
          tasks: [
            {
              departmentId: "department-1",
              title: "First task",
              priority: "MEDIUM",
            },
          ],
        },
        audit,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(repository.create).not.toHaveBeenCalled();
  });

  it("allows Super Admin to access projects globally", async () => {
    mockLoadAccessContext.mockResolvedValue({
      role: "SUPER_ADMIN",
      areaIds: [],
      branchIds: [],
      rolePermissions: [],
    });

    await service.getById("admin-1", "project-1");

    expect(repository.findById).toHaveBeenCalledWith("project-1");
  });

  it("passes global scope to Super Admin project listing", async () => {
    mockLoadAccessContext.mockResolvedValue({
      role: "SUPER_ADMIN",
      areaIds: [],
      branchIds: [],
      rolePermissions: [],
    });

    await service.list("admin-1", { page: 1, limit: 10 });

    expect(repository.list).toHaveBeenCalledWith(
      { page: 1, limit: 10 },
      expect.objectContaining({ isSuperAdmin: true }),
    );
  });

  it("prevents editing a submitted project", async () => {
    repository.findById.mockResolvedValue({
      id: "project-1",
      areaId: "area-1",
      status: "SUBMITTED",
    });

    await expect(
      service.update("user-1", "project-1", { name: "Updated project" }, audit),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(repository.update).not.toHaveBeenCalled();
  });

  it("submits a draft project", async () => {
    repository.submit.mockResolvedValue({ status: "SUBMITTED" });

    await service.submit("user-1", "project-1", audit);

    expect(repository.submit).toHaveBeenCalledWith(
      "project-1",
      expect.any(Date),
      audit,
    );
  });

  it("rejects review of a project that is not submitted", async () => {
    await expect(
      service.review("manager-1", "project-1", { decision: "APPROVE" }, audit),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(repository.review).not.toHaveBeenCalled();
  });
});
