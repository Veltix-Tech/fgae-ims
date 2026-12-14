import { AppError } from "../../utils/AppError.js";
import { loadAccessContext } from "../auth/accessService.js";
import { hasScopeAccess } from "../auth/accessPolicy.js";
import type {
  CreateProjectInput,
  UpdateProjectInput,
  ListProjectsQuery,
  ReviewProjectInput,
} from "./projects.schema.js";
import type { ProjectRepository } from "./projects.repository.js";
import {
  canEditProject,
  canReviewProject,
  canSubmitProject,
  getReviewedProjectStatus,
} from "./projects.workflow.js";
import type { ProjectStatus } from "./projects.workflow.js";

type ProjectRecord = {
  id: string;
  areaId: string;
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
      (context.role !== "SUPER_ADMIN" &&
        !hasScopeAccess(context, "AREA", project.areaId))
    ) {
      throw new AppError("Project not found", 404);
    }

    return { context, project };
  };

  return {
    async create(actorId: string, input: CreateProjectInput) {
      const context = await getActor(actorId);

      if (!hasScopeAccess(context, "AREA", input.areaId)) {
        throw new AppError("You cannot create a project in this area", 403);
      }

      return repository.create({
        ...input,
        createdById: actorId,
      });
    },

    async getById(actorId: string, projectId: string) {
      const { project } = await getScopedProject(actorId, projectId);
      return project;
    },

    async list(actorId: string, query: ListProjectsQuery) {
      const context = await getActor(actorId);

      return repository.list(query, {
        id: actorId,
        areaIds: context.areaIds,
        isSuperAdmin: context.role === "SUPER_ADMIN",
      });
    },

    async update(
      actorId: string,
      projectId: string,
      input: UpdateProjectInput,
    ) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canEditProject(project.status as ProjectStatus)) {
        throw new AppError("This project can no longer be edited", 409);
      }

      return repository.update(projectId, input);
    },

    async submit(actorId: string, projectId: string) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canSubmitProject(project.status as ProjectStatus)) {
        throw new AppError(
          "Project cannot be submitted in its current status",
          409,
        );
      }

      return repository.submit(projectId, new Date());
    },

    async review(
      actorId: string,
      projectId: string,
      input: ReviewProjectInput,
    ) {
      const { project } = await getScopedProject(actorId, projectId);

      if (!canReviewProject(project.status as ProjectStatus)) {
        throw new AppError("Only submitted projects can be reviewed", 409);
      }

      const status: "APPROVED" | "REJECTED" =
        input.decision === "APPROVE" ? "APPROVED" : "REJECTED";

      return repository.review(projectId, {
        status,
        reviewedById: actorId,
        reviewedAt: new Date(),
        ...(input.rejectionReason
          ? { rejectionReason: input.rejectionReason }
          : {}),
      });
    },
  };
};

export type ProjectService = ReturnType<typeof createProjectService>;
