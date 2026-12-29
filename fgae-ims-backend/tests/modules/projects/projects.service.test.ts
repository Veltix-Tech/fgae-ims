import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockLoadAccessContext } = vi.hoisted(() => ({
  mockLoadAccessContext: vi.fn(),
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: mockLoadAccessContext,
}));

import { createProjectService } from "../../../src/modules/projects/projects.service.js";

const audit = { actorId: "user-1" };

const input = {
  programId: "11111111-1111-4111-8111-111111111111",
  branchId: "branch-1",
  name: "Test project",
  startDate: "2026-12-01",
  tasks: [
    {
      departmentId: "22222222-2222-4222-8222-222222222222",
      title: "First task",
      priority: "MEDIUM" as const,
    },
  ],
};

const projectManager = {
  role: "PROJECT_MANAGER",
  areaIds: ["area-1"],
  branchIds: ["branch-1"],
  rolePermissions: [],
};

describe("Project service branch scope", () => {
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
    findBranchById: vi.fn(),
  };

  const service = createProjectService(repository);

  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadAccessContext.mockResolvedValue(projectManager);
    repository.findById.mockResolvedValue({
      id: "project-1",
      areaId: "area-1",
      branchId: "branch-1",
      status: "DRAFT",
    });
    repository.findBranchById.mockImplementation(async (id: string) => {
      const branches: Record<string, { id: string; areaId: string; status: string }> = {
        "branch-1": { id: "branch-1", areaId: "area-1", status: "ACTIVE" },
        "branch-2": { id: "branch-2", areaId: "area-1", status: "ACTIVE" },
        "branch-3": { id: "branch-3", areaId: "area-2", status: "ACTIVE" },
        "branch-closed": { id: "branch-closed", areaId: "area-1", status: "INACTIVE" },
      };
      return branches[id] ?? null;
    });
  });

  it("creates a project in the Project Manager's branch and takes the area from the branch", async () => {
    repository.create.mockResolvedValue({ id: "project-1" });

    await service.create("user-1", input, audit);

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        branchId: "branch-1",
        areaId: "area-1",
        createdById: "user-1",
      }),
      audit,
    );
  });

  it("rejects creation in another branch of the same area", async () => {
    await expect(
      service.create("user-1", { ...input, branchId: "branch-2" }, audit),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("rejects creation in a branch of another area", async () => {
    await expect(
      service.create("user-1", { ...input, branchId: "branch-3" }, audit),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("rejects an area that does not match the branch's area", async () => {
    await expect(
      service.create("user-1", { ...input, areaId: "area-2" }, audit),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("rejects a branch that does not exist", async () => {
    await expect(
      service.create("user-1", { ...input, branchId: "missing" }, audit),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("rejects an inactive branch", async () => {
    mockLoadAccessContext.mockResolvedValue({
      ...projectManager,
      branchIds: ["branch-closed"],
    });

    await expect(
      service.create("user-1", { ...input, branchId: "branch-closed" }, audit),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("lets a Project Manager read a project in their branch", async () => {
    await expect(service.getById("user-1", "project-1")).resolves.toMatchObject({
      id: "project-1",
    });
  });

  it("hides a project of another branch from a Project Manager", async () => {
    repository.findById.mockResolvedValue({
      id: "project-2",
      areaId: "area-1",
      branchId: "branch-2",
      status: "DRAFT",
    });

    await expect(service.getById("user-1", "project-2")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("does not let a Project Manager update a project of another branch", async () => {
    repository.findById.mockResolvedValue({
      id: "project-2",
      areaId: "area-1",
      branchId: "branch-2",
      status: "DRAFT",
    });

    await expect(
      service.update("user-1", "project-2", { name: "Changed" }, audit),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("does not let a Project Manager submit a project of another branch", async () => {
    repository.findById.mockResolvedValue({
      id: "project-2",
      areaId: "area-1",
      branchId: "branch-2",
      status: "DRAFT",
    });

    await expect(
      service.submit("user-1", "project-2", audit),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repository.submit).not.toHaveBeenCalled();
  });

  it("lets an Area Manager read any branch's project in their area", async () => {
    mockLoadAccessContext.mockResolvedValue({
      role: "AREA_MANAGER",
      areaIds: ["area-1"],
      branchIds: [],
      rolePermissions: [],
    });
    repository.findById.mockResolvedValue({
      id: "project-2",
      areaId: "area-1",
      branchId: "branch-2",
      status: "SUBMITTED",
    });

    await expect(service.getById("area-mgr", "project-2")).resolves.toMatchObject({
      id: "project-2",
    });
  });

  it("allows Super Admin to access projects globally", async () => {
    mockLoadAccessContext.mockResolvedValue({
      role: "SUPER_ADMIN",
      areaIds: [],
      branchIds: [],
      rolePermissions: [],
    });
    repository.findById.mockResolvedValue({
      id: "project-9",
      areaId: "area-9",
      branchId: "branch-9",
      status: "DRAFT",
    });

    await service.getById("admin-1", "project-9");

    expect(repository.findById).toHaveBeenCalledWith("project-9");
  });

  it("passes the branch scope to the project listing", async () => {
    await service.list("user-1", { page: 1, limit: 10 });

    expect(repository.list).toHaveBeenCalledWith(
      { page: 1, limit: 10 },
      expect.objectContaining({
        role: "PROJECT_MANAGER",
        branchIds: ["branch-1"],
        isSuperAdmin: false,
      }),
    );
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
      branchId: "branch-1",
      status: "SUBMITTED",
    });

    await expect(
      service.update("user-1", "project-1", { name: "Updated project" }, audit),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("submits a draft project in the actor's branch", async () => {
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
      service.review("user-1", "project-1", { decision: "APPROVE" }, audit),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repository.review).not.toHaveBeenCalled();
  });
});