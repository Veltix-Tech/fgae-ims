import { AppError } from "../../utils/AppError.js";
import { loadAccessContext } from "../auth/accessService.js";
import {
  canAccessProjectBranch,
  canCreateProjectInBranch,
} from "./projects.access.js";
import type {
  CreateProjectInput,
  CreateProjectTaskInput,
  UpdateProjectInput,
  UpdateProjectTaskBodyInput,
  ListProjectsQuery,
  ReviewProjectInput,
} from "./projects.schema.js";
import type {
  ProjectAuditContext,
  ProjectRepository,
} from "./projects.repository.js";
import {
  canEditProject,
  canReviewProject,
  canSubmitProject,
} from "./projects.workflow.js";
import type { ProjectStatus } from "./projects.workflow.js";

type ProjectRecord = {
  id: string;
  areaId: string;
  branchId: string;
  status: string;
};

export const createProjectService = (repository: ProjectRepository) => {
  const getActor = async (actorId: string) => {
    const context = await loadAccessContext(actorId);

    if (!context) {
      throw new AppError("Active user access required", 403);
    }

    return context;
  };

  const getScopedProject = async (actorId: string, projectId: string) => {
    const context = await getActor(actorId);
    const project = (await repository.findById(
      projectId,
    )) as ProjectRecord | null;

    if (
      !project ||
      !canAccessProjectBranch(context, project.branchId, project.areaId)
    ) {
      throw new AppError("Project not found", 404);
    }

    return { context, project };
  };

  return {
    async create(
      actorId: string,
      input: CreateProjectInput,
      audit: ProjectAuditContext,
    ) {
      const context = await getActor(actorId);

      const branch = await repository.findBranchById(input.branchId);
      if (!branch) {
        throw new AppError("Branch does not exist", 400);
      }
      if (input.areaId !== undefined && input.areaId !== branch.areaId) {
        throw new AppError(
          "Project area must match the selected branch's area",
          400,
        );
      }
      if (!canCreateProjectInBranch(context, branch.id, branch.areaId)) {
        throw new AppError("You cannot create a project in this branch", 403);
      }
      if (branch.status !== "ACTIVE") {
        throw new AppError("Branch must be active", 409);
      }

      return repository.create(
        { ...input, areaId: branch.areaId, createdById: actorId },
        audit,
      );
    },

    async getById(actorId: string, projectId: string) {
      const { project } = await getScopedProject(actorId, projectId);
      return project;
    },

    async list(actorId: string, query: ListProjectsQuery) {
      const context = await getActor(actorId);

      return repository.list(query, {
        id: actorId,
        role: context.role,
        areaIds: context.areaIds,
        branchIds: context.branchIds,
        isSuperAdmin: context.role === "SUPER_ADMIN",
      });
    },

    async update(
      actorId: string,
      projectId: string,
      input: UpdateProjectInput,
      audit: ProjectAuditContext,
    ) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canEditProject(project.status as ProjectStatus)) {
        throw new AppError("This project can no longer be edited", 409);
      }

      return repository.update(projectId, input, audit);
    },

    async submit(
      actorId: string,
      projectId: string,
      audit: ProjectAuditContext,
    ) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canSubmitProject(project.status as ProjectStatus)) {
        throw new AppError(
          "Project cannot be submitted in its current status",
          409,
        );
      }

      return repository.submit(projectId, new Date(), audit);
    },

    async review(
      actorId: string,
      projectId: string,
      input: ReviewProjectInput,
      audit: ProjectAuditContext,
    ) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canReviewProject(project.status as ProjectStatus)) {
        throw new AppError("Only submitted projects can be reviewed", 409);
      }

      const status: "APPROVED" | "REJECTED" =
        input.decision === "APPROVE" ? "APPROVED" : "REJECTED";

      return repository.review(
        projectId,
        {
          status,
          reviewedById: actorId,
          reviewedAt: new Date(),
          ...(input.rejectionReason
            ? { rejectionReason: input.rejectionReason }
            : {}),
        },
        audit,
      );
    },

    async createTask(
      actorId: string,
      projectId: string,
      input: CreateProjectTaskInput,
      audit: ProjectAuditContext,
    ) {
      const { project } = await getScopedProject(actorId, projectId);
      if (!["APPROVED", "ACTIVE"].includes(project.status)) {
        throw new AppError(
          "Tasks can only be added to approved or active projects",
          409,
        );
      }

      return repository.createTask(projectId, input, audit);
    },

    async updateTask(
      actorId: string,
      projectId: string,
      taskId: string,
      input: UpdateProjectTaskBodyInput,
      audit: ProjectAuditContext,
    ) {
      const { project } = await getScopedProject(actorId, projectId);
      if (!["DRAFT", "REJECTED", "APPROVED"].includes(project.status)) {
        throw new AppError(
          "Tasks can no longer be edited in this project lifecycle state",
          409,
        );
      }

      return repository.updateTask(projectId, taskId, input, audit);
    },

    async listTasks(actorId: string, projectId: string) {
      await getScopedProject(actorId, projectId);
      return repository.listTasks(projectId);
    },
  };
};

export type ProjectService = ReturnType<typeof createProjectService>;