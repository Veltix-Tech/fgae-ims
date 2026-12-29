import { AppError } from "../../utils/AppError.js";
import { hasPermission, hasScopeAccess } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";

import type {
  CreateTaskAssignmentInput,
  UpdateTaskAssignmentStatusInput,
} from "./taskAssignments.schema.js";

import type {
  TaskAssignmentRepository,
  TaskAssignmentRecord,
  TaskAssignmentListQuery,
  TaskAssignmentActor,
  TaskAssignmentAuditContext,
} from "./taskAssignments.repository.js";

import {
  canAssignTask,
  canVolunteerUpdateTask,
} from "./taskAssignments.workflow.js";

export const createTaskAssignmentService = (
  repository: TaskAssignmentRepository,
) => {
  const getActor = async (actorId: string) => {
    const context = await loadAccessContext(actorId);

    if (!context) {
      throw new AppError("Access denied", 403);
    }

    return context;
  };

  const getScopedAssignment = async (actorId: string, assignmentId: string) => {
    const context = await getActor(actorId);
    const assignment = await repository.findById(assignmentId);

    if (!assignment) {
      throw new AppError("Task assignment not found", 404);
    }

    if (context.role === "SUPER_ADMIN") {
      return { context, assignment };
    }

    if (context.role === "VOLUNTEER") {
      if (assignment.volunteerUserId !== actorId) {
        throw new AppError("Task assignment not found", 404);
      }

      return { context, assignment };
    }

    if (
      context.role === "FIELD_SUPERVISOR" &&
      assignment.supervisorId !== actorId
    ) {
      throw new AppError("Task assignment not found", 404);
    }

    const allowed = hasScopeAccess(
      context,
      "BRANCH",
      assignment.branchId,
      assignment.areaId,
    );

    if (!allowed) {
      throw new AppError("Task assignment not found", 404);
    }

    return { context, assignment };
  };

  return {
    async create(
      actorId: string,
      input: CreateTaskAssignmentInput,
      audit: TaskAssignmentAuditContext = { actorId },
    ) {
      const context = await getActor(actorId);

      if (
        !hasPermission(context, PERMISSIONS.TASK_ASSIGN) ||
        !["FIELD_SUPERVISOR", "SUPER_ADMIN"].includes(context.role)
      ) {
        throw new AppError("You cannot assign tasks", 403);
      }

      const task = await repository.findTask(input.taskId);

      if (!task) {
        throw new AppError("Task not found", 404);
      }

      const deployment = await repository.findDeployment(
        input.volunteerAssignmentId,
      );

      if (!deployment) {
        throw new AppError("Volunteer deployment not found", 404);
      }

      if (
        !canAssignTask(task.projectStatus, deployment.status) ||
        task.projectId !== deployment.projectId
      ) {
        throw new AppError(
          "Task and volunteer deployment must belong to the same active project",
          409,
        );
      }

      if (
        task.departmentId !== deployment.volunteerDepartmentId ||
        !task.departmentActive ||
        deployment.volunteerUserStatus !== "ACTIVE" ||
        deployment.volunteerRole !== "VOLUNTEER"
      ) {
        throw new AppError(
          "Volunteer must have an active account and belong to the task department",
          409,
        );
      }

      if (
        !task.supervisorId ||
        task.supervisorId !== deployment.supervisorId ||
        (context.role === "FIELD_SUPERVISOR" &&
          deployment.supervisorId !== actorId)
      ) {
        throw new AppError(
          "Task and volunteer deployment must be under the same assigned supervisor",
          403,
        );
      }

      if (
        !hasScopeAccess(
          context,
          "BRANCH",
          deployment.branchId,
          deployment.areaId,
        )
      ) {
        throw new AppError("You cannot assign tasks outside your scope", 403);
      }

      const duplicate = await repository.exists(
        input.taskId,
        input.volunteerAssignmentId,
      );

      if (duplicate) {
        throw new AppError(
          "This task is already assigned to this volunteer",
          409,
        );
      }

      return repository.create(
        {
          ...input,
          assignedById: actorId,
        },
        audit,
      );
    },

    async getById(actorId: string, assignmentId: string) {
      const { assignment } = await getScopedAssignment(actorId, assignmentId);

      return assignment;
    },

    async list(actorId: string, query: TaskAssignmentListQuery) {
      const context = await getActor(actorId);

      if (!hasPermission(context, PERMISSIONS.TASK_READ)) {
        throw new AppError("You cannot view task assignments", 403);
      }

      const actor: TaskAssignmentActor = {
        userId: actorId,
        role: context.role,
        areaIds: context.areaIds,
        branchIds: context.branchIds,
        isSuperAdmin: context.role === "SUPER_ADMIN",
      };

      return repository.list(query, actor);
    },

    async updateStatus(
      actorId: string,
      assignmentId: string,
      input: UpdateTaskAssignmentStatusInput,
      audit: TaskAssignmentAuditContext = { actorId },
    ): Promise<TaskAssignmentRecord> {
      const context = await getActor(actorId);

      if (
        !hasPermission(context, PERMISSIONS.TASK_STATUS_UPDATE) ||
        context.role !== "VOLUNTEER"
      ) {
        throw new AppError("You cannot update task status", 403);
      }

      const { assignment } = await getScopedAssignment(actorId, assignmentId);

      if (
        input.status === "COMPLETED" &&
        !(await repository.canComplete(assignmentId))
      ) {
        throw new AppError(
          "A 100% progress submission must be approved before completing the task",
          409,
        );
      }

      const allowed = canVolunteerUpdateTask(
        actorId,
        assignment.volunteerUserId,
        assignment.status,
        input.status,
      );

      if (!allowed) {
        throw new AppError("You cannot make this task status change", 409);
      }

      return repository.updateStatus(
        assignmentId,
        {
          status: input.status,
          completedAt: input.status === "COMPLETED" ? new Date() : null,
          expectedStatus: assignment.status,
        },
        audit,
      );
    },
  };
};

export type TaskAssignmentService = ReturnType<
  typeof createTaskAssignmentService
>;
