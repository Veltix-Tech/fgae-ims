import type {
  CreateTaskAssignmentInput,
  UpdateTaskAssignmentStatusInput,
} from "./taskAssignments.schema.js";

export interface TaskAssignmentAuditContext {
  actorId: string;
  request?: import("express").Request;
}

export interface TaskAssignmentTask {
  id: string;
  projectId: string;
  projectStatus: string;
  departmentId: string;
  departmentActive: boolean;
  supervisorId: string | null;
}

export interface TaskAssignmentDeployment {
  id: string;
  projectId: string;
  volunteerUserId: string;
  volunteerUserStatus: string;
  volunteerRole: string | null;
  volunteerDepartmentId: string;
  supervisorId: string;
  status: string;
  branchId: string;
  areaId: string;
}

export interface TaskAssignmentRecord {
  id: string;
  taskId: string;
  volunteerAssignmentId: string;
  assignedById: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  assignedAt: Date;
  completedAt: Date | null;
  volunteerUserId: string;
  supervisorId: string;
  branchId: string;
  areaId: string;
  projectId: string;
}

export interface TaskAssignmentActor {
  userId: string;
  role: string;
  areaIds: readonly string[];
  branchIds: readonly string[];
  isSuperAdmin: boolean;
}

export interface TaskAssignmentListQuery {
  page: number;
  limit: number;
  status?: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  taskId?: string;
  volunteerAssignmentId?: string;
}

export interface TaskAssignmentRepository {
  findTask(taskId: string): Promise<TaskAssignmentTask | null>;

  findDeployment(
    volunteerAssignmentId: string,
  ): Promise<TaskAssignmentDeployment | null>;

  exists(taskId: string, volunteerAssignmentId: string): Promise<boolean>;

  canComplete(assignmentId: string): Promise<boolean>;

  create(
    input: CreateTaskAssignmentInput & { assignedById: string },
    audit: TaskAssignmentAuditContext,
  ): Promise<TaskAssignmentRecord>;

  findById(id: string): Promise<TaskAssignmentRecord | null>;

  list(
    query: TaskAssignmentListQuery,
    actor: TaskAssignmentActor,
  ): Promise<unknown>;

  updateStatus(
    id: string,
    input: UpdateTaskAssignmentStatusInput & {
      completedAt: Date | null;
      expectedStatus: TaskAssignmentRecord["status"];
    },
    audit: TaskAssignmentAuditContext,
  ): Promise<TaskAssignmentRecord>;
}
