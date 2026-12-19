import type {
  CreateProjectInput,
  UpdateProjectInput,
  ListProjectsQuery,
  CreateProjectTaskInput,
  UpdateProjectTaskBodyInput,
} from "./projects.schema.js";

export interface ProjectAuditContext {
  actorId: string;
  request?: import("express").Request;
}

export interface ProjectActor {
  id: string;
  areaIds: readonly string[];
  isSuperAdmin: boolean;
}

export interface ProjectRepository {
  create(
    data: CreateProjectInput & { createdById: string },
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  findById(id: string): Promise<unknown | null>;

  update(
    id: string,
    data: UpdateProjectInput,
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  list(query: ListProjectsQuery, actor: ProjectActor): Promise<unknown>;

  submit(
    id: string,
    submittedAt: Date,
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  review(
    id: string,
    data: {
      status: "APPROVED" | "REJECTED";
      reviewedById: string;
      reviewedAt: Date;
      rejectionReason?: string;
    },
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  createTask(
    projectId: string,
    input: CreateProjectTaskInput,
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  updateTask(
    projectId: string,
    taskId: string,
    input: UpdateProjectTaskBodyInput,
    audit: ProjectAuditContext,
  ): Promise<unknown>;

  listTasks(projectId: string): Promise<unknown>;
}

export interface ProjectActor {
  id: string;
  areaIds: readonly string[];
  isSuperAdmin: boolean;
}
