import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadAccessContext } from "../../../src/modules/auth/accessService.js";
import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";
import type { UserAccessContext } from "../../../src/modules/auth/accessPolicy.js";

import { createTaskAssignmentService } from "../../../src/modules/taskAssignments/taskAssignments.service.js";
import type {
  TaskAssignmentRepository,
  TaskAssignmentRecord,
} from "../../../src/modules/taskAssignments/taskAssignments.repository.js";

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: vi.fn(),
}));

const supervisorContext: UserAccessContext = {
  role: "FIELD_SUPERVISOR",
  rolePermissions: [PERMISSIONS.TASK_ASSIGN, PERMISSIONS.TASK_READ],
  areaIds: ["area-1"],
  branchIds: ["branch-1"],
};

const volunteerContext: UserAccessContext = {
  role: "VOLUNTEER",
  rolePermissions: [PERMISSIONS.TASK_READ, PERMISSIONS.TASK_STATUS_UPDATE],
  areaIds: [],
  branchIds: [],
};

const assignment: TaskAssignmentRecord = {
  id: "assignment-1",
  taskId: "task-1",
  volunteerAssignmentId: "deployment-1",
  assignedById: "supervisor-1",
  status: "PENDING",
  assignedAt: new Date(),
  completedAt: null,
  volunteerUserId: "volunteer-1",
  supervisorId: "supervisor-1",
  branchId: "branch-1",
  areaId: "area-1",
  projectId: "project-1",
};

const repository: TaskAssignmentRepository = {
  findTask: vi.fn(),
  findDeployment: vi.fn(),
  exists: vi.fn(),
  canComplete: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  list: vi.fn(),
  updateStatus: vi.fn(),
};

const service = createTaskAssignmentService(repository);

describe("Task Assignment Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(loadAccessContext).mockResolvedValue(supervisorContext);

    vi.mocked(repository.findTask).mockResolvedValue({
      id: "task-1",
      projectId: "project-1",
      projectStatus: "ACTIVE",
      departmentId: "department-1",
      departmentActive: true,
      supervisorId: "supervisor-1",
    });

    vi.mocked(repository.findDeployment).mockResolvedValue({
      id: "deployment-1",
      projectId: "project-1",
      volunteerUserId: "volunteer-1",
      volunteerUserStatus: "ACTIVE",
      volunteerRole: "VOLUNTEER",
      volunteerDepartmentId: "department-1",
      supervisorId: "supervisor-1",
      status: "ACTIVE",
      branchId: "branch-1",
      areaId: "area-1",
    });

    vi.mocked(repository.exists).mockResolvedValue(false);
    vi.mocked(repository.canComplete).mockResolvedValue(true);
    vi.mocked(repository.create).mockResolvedValue(assignment);
    vi.mocked(repository.findById).mockResolvedValue(assignment);
    vi.mocked(repository.list).mockResolvedValue([assignment]);
    vi.mocked(repository.updateStatus).mockResolvedValue({
      ...assignment,
      status: "IN_PROGRESS",
    });
  });

  describe("create", () => {
    const input = {
      taskId: "task-1",
      volunteerAssignmentId: "deployment-1",
    };

    it("allows a Field Supervisor to assign a task", async () => {
      const result = await service.create("supervisor-1", input);

      expect(result).toEqual(assignment);
      expect(repository.create).toHaveBeenCalledWith({
        ...input,
        assignedById: "supervisor-1",
      }, { actorId: "supervisor-1" });
    });

    it("rejects assignments to a task from another project", async () => {
      vi.mocked(repository.findDeployment).mockResolvedValue({
        id: "deployment-1",
        projectId: "project-2",
        volunteerUserId: "volunteer-1",
        volunteerUserStatus: "ACTIVE",
        volunteerRole: "VOLUNTEER",
        volunteerDepartmentId: "department-1",
        supervisorId: "supervisor-1",
        status: "ACTIVE",
        branchId: "branch-1",
        areaId: "area-1",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow();

      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects duplicate task assignments", async () => {
      vi.mocked(repository.exists).mockResolvedValue(true);

      await expect(service.create("supervisor-1", input)).rejects.toThrow();

      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects assignments outside the supervisor's scope", async () => {
      vi.mocked(repository.findDeployment).mockResolvedValue({
        id: "deployment-1",
        projectId: "project-1",
        volunteerUserId: "volunteer-1",
        volunteerUserStatus: "ACTIVE",
        volunteerRole: "VOLUNTEER",
        volunteerDepartmentId: "department-1",
        supervisorId: "supervisor-1",
        status: "ACTIVE",
        branchId: "branch-2",
        areaId: "area-2",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow();

      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects assignments when the project is not active", async () => {
      vi.mocked(repository.findTask).mockResolvedValue({
        id: "task-1",
        projectId: "project-1",
        projectStatus: "APPROVED",
        departmentId: "department-1",
        departmentActive: true,
        supervisorId: "supervisor-1",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow();

      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects volunteers from a different registered department", async () => {
      vi.mocked(repository.findDeployment).mockResolvedValue({
        id: "deployment-1",
        projectId: "project-1",
        volunteerUserId: "volunteer-1",
        volunteerUserStatus: "ACTIVE",
        volunteerRole: "VOLUNTEER",
        volunteerDepartmentId: "department-2",
        supervisorId: "supervisor-1",
        status: "ACTIVE",
        branchId: "branch-1",
        areaId: "area-1",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow(
        /task department/i,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects volunteers not supervised by the task's assigned supervisor", async () => {
      vi.mocked(repository.findDeployment).mockResolvedValue({
        id: "deployment-1",
        projectId: "project-1",
        volunteerUserId: "volunteer-1",
        volunteerUserStatus: "ACTIVE",
        volunteerRole: "VOLUNTEER",
        volunteerDepartmentId: "department-1",
        supervisorId: "supervisor-2",
        status: "ACTIVE",
        branchId: "branch-1",
        areaId: "area-1",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow(
        /same assigned supervisor/i,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects volunteers whose login is not active", async () => {
      vi.mocked(repository.findDeployment).mockResolvedValue({
        id: "deployment-1",
        projectId: "project-1",
        volunteerUserId: "volunteer-1",
        volunteerUserStatus: "INACTIVE",
        volunteerRole: "VOLUNTEER",
        volunteerDepartmentId: "department-1",
        supervisorId: "supervisor-1",
        status: "ACTIVE",
        branchId: "branch-1",
        areaId: "area-1",
      });

      await expect(service.create("supervisor-1", input)).rejects.toThrow(
        /active account/i,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe("list", () => {
    it("allows authorized users to list task assignments", async () => {
      const result = await service.list("supervisor-1", {
        page: 1,
        limit: 20,
      });

      expect(result).toEqual([assignment]);
      expect(repository.list).toHaveBeenCalled();
    });

    it("passes the actor scope to the repository", async () => {
      await service.list("supervisor-1", {
        page: 1,
        limit: 20,
      });

      expect(repository.list).toHaveBeenCalledWith(
        { page: 1, limit: 20 },
        expect.objectContaining({
          userId: "supervisor-1",
          role: "FIELD_SUPERVISOR",
          areaIds: ["area-1"],
          branchIds: ["branch-1"],
        }),
      );
    });
  });

  describe("updateStatus", () => {
    it("allows a volunteer to update their own task status", async () => {
      vi.mocked(loadAccessContext).mockResolvedValue(volunteerContext);

      const result = await service.updateStatus("volunteer-1", "assignment-1", {
        status: "IN_PROGRESS",
      });

      expect(result.status).toBe("IN_PROGRESS");
      expect(repository.updateStatus).toHaveBeenCalledWith("assignment-1", {
        status: "IN_PROGRESS",
        completedAt: null,
        expectedStatus: "PENDING",
      }, { actorId: "volunteer-1" });
    });

    it("rejects a volunteer updating another volunteer's task", async () => {
      vi.mocked(loadAccessContext).mockResolvedValue(volunteerContext);

      await expect(
        service.updateStatus("another-volunteer", "assignment-1", {
          status: "IN_PROGRESS",
        }),
      ).rejects.toThrow();

      expect(repository.updateStatus).not.toHaveBeenCalled();
    });

    it("sets completedAt when a volunteer completes a task", async () => {
      vi.mocked(loadAccessContext).mockResolvedValue(volunteerContext);

      vi.mocked(repository.findById).mockResolvedValue({
        ...assignment,
        status: "IN_PROGRESS",
      });

      await service.updateStatus("volunteer-1", "assignment-1", {
        status: "COMPLETED",
      });

      expect(repository.updateStatus).toHaveBeenCalledWith(
        "assignment-1",
        expect.objectContaining({
          status: "COMPLETED",
          expectedStatus: "IN_PROGRESS",
          completedAt: expect.any(Date),
        }),
        { actorId: "volunteer-1" },
      );
    });

    it("requires approved 100 percent progress before completion", async () => {
      vi.mocked(loadAccessContext).mockResolvedValue(volunteerContext);
      vi.mocked(repository.findById).mockResolvedValue({
        ...assignment,
        status: "IN_PROGRESS",
      });
      vi.mocked(repository.canComplete).mockResolvedValue(false);

      await expect(
        service.updateStatus("volunteer-1", "assignment-1", {
          status: "COMPLETED",
        }),
      ).rejects.toThrow(/100% progress submission must be approved/i);
      expect(repository.updateStatus).not.toHaveBeenCalled();
    });
  });
});
