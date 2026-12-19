import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createAuditLog } from "../../utils/audit.js";
import { hasPermission, hasScopeAccess } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import type { AssignTaskSupervisorInput } from "./taskDelegation.schema.js";

const getContext = async (userId: string) => {
  const context = await loadAccessContext(userId);
  if (!context) throw new AppError("Active user access required", 403);
  return context;
};

const hasAreaScope = async (
  context: Awaited<ReturnType<typeof getContext>>,
  areaId: string,
): Promise<boolean> => {
  if (hasScopeAccess(context, "AREA", areaId)) return true;
  if (context.branchIds.length === 0) return false;
  const branch = await prisma.branch.findFirst({
    where: {
      id: { in: [...context.branchIds] },
      areaId,
      status: "ACTIVE",
    },
    select: { id: true },
  });
  return Boolean(branch);
};

const getTask = async (taskId: string) => {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      project: {
        select: { id: true, name: true, status: true, areaId: true },
      },
      department: { select: { id: true, code: true, name: true, isActive: true } },
    },
  });
  if (!task) throw new AppError("Task not found", 404);
  return task;
};

const hasCurrentTaskSupervision = async (
  taskId: string,
  supervisorId: string,
): Promise<boolean> =>
  Boolean(
    await prisma.taskSupervisorAssignment.findFirst({
      where: { taskId, supervisorId, status: "ACTIVE" },
      select: { id: true },
    }),
  );

const assertSupervisorEligible = async (
  supervisorId: string,
  projectAreaId: string,
) => {
  const context = await getContext(supervisorId);
  if (context.role !== "FIELD_SUPERVISOR") {
    throw new AppError("Assigned user must be an active Field Supervisor", 400);
  }
  if (!(await hasAreaScope(context, projectAreaId))) {
    throw new AppError(
      "Field Supervisor is not assigned within the project's area",
      400,
    );
  }
};

export const assignTaskSupervisor = async (
  actorId: string,
  taskId: string,
  input: AssignTaskSupervisorInput,
  request?: import("express").Request,
) => {
  const context = await getContext(actorId);
  if (
    !hasPermission(context, PERMISSIONS.TASK_SUPERVISOR_ASSIGN) ||
    !["PROJECT_MANAGER", "SUPER_ADMIN"].includes(context.role)
  ) {
    throw new AppError("You cannot assign tasks to supervisors", 403);
  }

  const task = await getTask(taskId);
  if (!hasScopeAccess(context, "AREA", task.project.areaId)) {
    throw new AppError("Task not found", 404);
  }
  if (!["APPROVED", "ACTIVE"].includes(task.project.status)) {
    throw new AppError(
      "Supervisor assignments require an approved project",
      409,
    );
  }
  if (!task.department.isActive) {
    throw new AppError("Task department is inactive", 409);
  }
  await assertSupervisorEligible(input.supervisorId, task.project.areaId);

  const result = await prisma.$transaction(
    async (tx) => {
      const current = await tx.taskSupervisorAssignment.findFirst({
        where: { taskId, status: "ACTIVE" },
      });
      if (current?.supervisorId === input.supervisorId) {
        throw new AppError("This supervisor is already assigned to the task", 409);
      }

      const now = new Date();
      if (current) {
        await tx.taskSupervisorAssignment.update({
          where: { id: current.id },
          data: { status: "REASSIGNED", endedAt: now },
        });
      }

      const assigned = await tx.taskSupervisorAssignment.create({
        data: {
          taskId,
          supervisorId: input.supervisorId,
          assignedById: actorId,
          notes: input.notes ?? null,
        },
        include: {
          supervisor: {
            select: { id: true, firstName: true, middleName: true, lastName: true },
          },
        },
      });
      await createAuditLog(tx, {
        actorId,
        action: current ? "UPDATE" : "CREATE",
        entity: "TASK_SUPERVISOR_ASSIGNMENT",
        entityId: assigned.id,
        ...(request ? { request } : {}),
        scope: { areaId: task.project.areaId },
        oldValues: current
          ? {
              assignmentId: current.id,
              supervisorId: current.supervisorId,
              status: current.status,
            }
          : null,
        newValues: {
          assignmentId: assigned.id,
          supervisorId: input.supervisorId,
          status: assigned.status,
          taskId,
          departmentId: task.departmentId,
        },
      });
      return assigned;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  return result;
};

const assertTaskVisible = async (actorId: string, taskId: string) => {
  const context = await getContext(actorId);
  const task = await getTask(taskId);
  if (context.role === "FIELD_SUPERVISOR") {
    if (!(await hasCurrentTaskSupervision(taskId, actorId))) {
      throw new AppError("Task not found", 404);
    }
    if (!(await hasAreaScope(context, task.project.areaId))) {
      throw new AppError("Task not found", 404);
    }
  } else if (!hasScopeAccess(context, "AREA", task.project.areaId)) {
    throw new AppError("Task not found", 404);
  }
  return { context, task };
};

export const listTaskSupervisorAssignments = async (
  actorId: string,
  taskId: string,
) => {
  await assertTaskVisible(actorId, taskId);
  return prisma.taskSupervisorAssignment.findMany({
    where: { taskId },
    include: {
      supervisor: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
      assignedBy: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
    },
    orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
  });
};

export const listMySupervisedTasks = async (actorId: string) => {
  const context = await getContext(actorId);
  if (
    context.role !== "FIELD_SUPERVISOR" ||
    !hasPermission(context, PERMISSIONS.TASK_READ)
  ) {
    throw new AppError("Only Field Supervisors can view their task queue", 403);
  }
  const assignments = await prisma.taskSupervisorAssignment.findMany({
    where: {
      supervisorId: actorId,
      status: "ACTIVE",
      task: { project: { status: { in: ["APPROVED", "ACTIVE"] } } },
    },
    include: {
      task: {
        include: {
          project: {
            select: { id: true, name: true, status: true, areaId: true },
          },
          department: { select: { id: true, code: true, name: true } },
          _count: { select: { assignments: true } },
        },
      },
    },
    orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
  });
  const scoped: typeof assignments = [];
  for (const assignment of assignments) {
    if (await hasAreaScope(context, assignment.task.project.areaId)) {
      scoped.push(assignment);
    }
  }
  return scoped;
};

export const listEligibleVolunteersForTask = async (
  actorId: string,
  taskId: string,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "FIELD_SUPERVISOR" ||
    !hasPermission(context, PERMISSIONS.TASK_ASSIGN)
  ) {
    throw new AppError("You cannot view task-eligible volunteers", 403);
  }
  const { task } = await assertTaskVisible(actorId, taskId);
  if (!(await hasCurrentTaskSupervision(taskId, actorId))) {
    throw new AppError("Task not found", 404);
  }

  const deployments = await prisma.volunteerAssignment.findMany({
    where: {
      projectId: task.projectId,
      supervisorId: actorId,
      status: "ACTIVE",
      volunteer: {
        departmentId: task.departmentId,
        person: {
          user: {
            is: {
              status: "ACTIVE",
            },
          },
        },
      },
      taskAssignments: { none: { taskId } },
    },
    include: {
      branch: { select: { id: true, name: true, areaId: true } },
      healthFacility: { select: { id: true, name: true } },
      volunteer: {
        select: {
          id: true,
          volunteerNumber: true,
          department: { select: { id: true, name: true, code: true } },
          person: {
            select: {
              firstName: true,
              lastName: true,
              user: {
                select: {
                  id: true,
                  status: true,
                  roleAssignments: {
                    where: { revokedAt: null },
                    select: { role: { select: { code: true } } },
                  },
                },
              },
            },
          },
          skills: {
            include: { skill: { select: { id: true, name: true } } },
          },
        },
      },
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
  });
  return deployments.filter(
    (deployment) =>
      deployment.volunteer.person.user?.roleAssignments.length === 1 &&
      deployment.volunteer.person.user.roleAssignments[0]?.role.code ===
        "VOLUNTEER" &&
      hasScopeAccess(
        context,
        "BRANCH",
        deployment.branchId,
        deployment.branch.areaId,
      ),
  );
};

export const assertTaskSupervisorCanManage = async (
  actorId: string,
  taskId: string,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "FIELD_SUPERVISOR" ||
    !hasPermission(context, PERMISSIONS.TASK_ASSIGN) ||
    !(await hasCurrentTaskSupervision(taskId, actorId))
  ) {
    throw new AppError("You cannot manage this task", 403);
  }
  const task = await getTask(taskId);
  if (!(await hasAreaScope(context, task.project.areaId))) {
    throw new AppError("Task not found", 404);
  }
  return { context, task };
};
