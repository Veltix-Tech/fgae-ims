import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createAuditLog } from "../../utils/audit.js";
import type {
  TaskAssignmentActor,
  TaskAssignmentAuditContext,
  TaskAssignmentRecord,
  TaskAssignmentRepository,
  TaskAssignmentTask,
  TaskAssignmentDeployment,
  TaskAssignmentListQuery,
} from "./taskAssignments.repository.js";
import type {
  CreateTaskAssignmentInput,
  UpdateTaskAssignmentStatusInput,
} from "./taskAssignments.schema.js";

const assignmentInclude = {
  task: {
    include: {
      project: {
        select: {
          id: true,
          name: true,
          status: true,
          areaId: true,
          area: { select: { id: true, name: true } },
        },
      },
      department: {
        select: { id: true, code: true, name: true, isActive: true },
      },
      supervisorAssignments: {
        where: { status: "ACTIVE" },
        select: { supervisorId: true },
      },
    },
  },
  volunteerAssignment: {
    include: {
      volunteer: {
        include: {
          person: {
            include: {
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
          department: { select: { id: true, code: true, name: true } },
        },
      },
      branch: {
        select: { id: true, name: true, areaId: true },
      },
    },
  },
  assignedBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
} satisfies Prisma.TaskAssignmentInclude;

const mapRecord = (
  record: Prisma.TaskAssignmentGetPayload<{ include: typeof assignmentInclude }>,
): TaskAssignmentRecord => ({
  id: record.id,
  taskId: record.taskId,
  volunteerAssignmentId: record.volunteerAssignmentId,
  assignedById: record.assignedById,
  status: record.status,
  assignedAt: record.assignedAt,
  completedAt: record.completedAt,
  volunteerUserId: record.volunteerAssignment.volunteer.person.user?.id ?? "",
  supervisorId: record.task.supervisorAssignments[0]?.supervisorId ?? "",
  branchId: record.volunteerAssignment.branchId,
  areaId: record.volunteerAssignment.branch.areaId,
  projectId: record.task.projectId,
});

const baseWhere = (query: TaskAssignmentListQuery) => ({
  ...(query.status ? { status: query.status } : {}),
  ...(query.taskId ? { taskId: query.taskId } : {}),
  ...(query.volunteerAssignmentId
    ? { volunteerAssignmentId: query.volunteerAssignmentId }
    : {}),
});

const actorScopeWhere = (
  actor: TaskAssignmentActor,
): Prisma.TaskAssignmentWhereInput => {
  if (actor.isSuperAdmin) return {};
  if (actor.role === "VOLUNTEER") {
    return {
      volunteerAssignment: {
        volunteer: {
          person: {
            user: { is: { id: actor.userId } },
          },
        },
      },
    };
  }
  if (actor.role === "FIELD_SUPERVISOR") {
    return {
      task: {
        supervisorAssignments: {
          some: { supervisorId: actor.userId, status: "ACTIVE" },
        },
      },
    };
  }

  const scope: Prisma.TaskAssignmentWhereInput[] = [];
  if (actor.areaIds.length > 0) {
    scope.push({ task: { project: { areaId: { in: [...actor.areaIds] } } } });
  }
  if (actor.branchIds.length > 0) {
    scope.push({
      volunteerAssignment: { branchId: { in: [...actor.branchIds] } },
    });
  }
  return scope.length > 0 ? { OR: scope } : { id: { in: [] } };
};

const writeAudit = (
  tx: Prisma.TransactionClient,
  audit: TaskAssignmentAuditContext,
  action: string,
  assignmentId: string,
  status: string,
) =>
  createAuditLog(tx, {
    actorId: audit.actorId,
    action,
    entity: "TASK_ASSIGNMENT",
    entityId: assignmentId,
    ...(audit.request ? { request: audit.request } : {}),
    newValues: { status },
  });

export const prismaTaskAssignmentRepository: TaskAssignmentRepository = {
  async findTask(taskId: string): Promise<TaskAssignmentTask | null> {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        projectId: true,
        departmentId: true,
        project: { select: { status: true, areaId: true } },
        department: { select: { isActive: true } },
        supervisorAssignments: {
          where: { status: "ACTIVE" },
          select: { supervisorId: true },
        },
      },
    });
    if (!task) return null;
    return {
      id: task.id,
      projectId: task.projectId,
      projectStatus: task.project.status,
      departmentId: task.departmentId,
      departmentActive: task.department.isActive,
      supervisorId: task.supervisorAssignments[0]?.supervisorId ?? null,
    };
  },

  async findDeployment(
    volunteerAssignmentId: string,
  ): Promise<TaskAssignmentDeployment | null> {
    const deployment = await prisma.volunteerAssignment.findUnique({
      where: { id: volunteerAssignmentId },
      select: {
        id: true,
        projectId: true,
        supervisorId: true,
        status: true,
        branchId: true,
        branch: { select: { areaId: true } },
        volunteer: {
          select: {
            departmentId: true,
            person: {
              select: {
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
          },
        },
      },
    });
    if (!deployment) return null;
    const volunteerUser = deployment.volunteer.person.user;
    return {
      id: deployment.id,
      projectId: deployment.projectId,
      volunteerUserId: volunteerUser?.id ?? "",
      volunteerUserStatus: volunteerUser?.status ?? "INACTIVE",
      volunteerRole:
        volunteerUser?.roleAssignments.length === 1
          ? volunteerUser.roleAssignments[0]?.role.code ?? null
          : null,
      volunteerDepartmentId: deployment.volunteer.departmentId,
      supervisorId: deployment.supervisorId,
      status: deployment.status,
      branchId: deployment.branchId,
      areaId: deployment.branch.areaId,
    };
  },

  async exists(taskId: string, volunteerAssignmentId: string) {
    return (
      (await prisma.taskAssignment.count({
        where: { taskId, volunteerAssignmentId },
      })) > 0
    );
  },

  async canComplete(assignmentId: string) {
    const latest = await prisma.taskProgressSubmission.findFirst({
      where: { taskAssignmentId: assignmentId },
      orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      select: { status: true, progressPercent: true },
    });
    return latest?.status === "APPROVED" && latest.progressPercent === 100;
  },

  async create(
    input: CreateTaskAssignmentInput & { assignedById: string },
    audit: TaskAssignmentAuditContext,
  ) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const [task, deployment] = await Promise.all([
            tx.task.findUnique({
              where: { id: input.taskId },
              select: {
                departmentId: true,
                department: { select: { isActive: true } },
              },
            }),
            tx.volunteerAssignment.findUnique({
              where: { id: input.volunteerAssignmentId },
              select: { volunteer: { select: { departmentId: true } } },
            }),
          ]);
          if (
            !task ||
            !deployment ||
            !task.department.isActive ||
            task.departmentId !== deployment.volunteer.departmentId
          ) {
            throw new AppError(
              "Volunteer must belong to the task's active Department",
              409,
            );
          }

          const created = await tx.taskAssignment.create({
            data: input,
            include: assignmentInclude,
          });

          await writeAudit(tx, audit, "CREATE", created.id, created.status);
          return mapRecord(created);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        throw new AppError(
          "Task or volunteer Department changed during assignment; retry",
          409,
        );
      }
      throw error;
    }
  },

  async findById(id: string) {
    const record = await prisma.taskAssignment.findUnique({
      where: { id },
      include: assignmentInclude,
    });
    return record ? mapRecord(record) : null;
  },

  async list(query: TaskAssignmentListQuery, actor: TaskAssignmentActor) {
    const where: Prisma.TaskAssignmentWhereInput = {
      AND: [baseWhere(query), actorScopeWhere(actor)],
    };
    const skip = (query.page - 1) * query.limit;
    const [records, total] = await Promise.all([
      prisma.taskAssignment.findMany({
        where,
        include: assignmentInclude,
        orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.taskAssignment.count({ where }),
    ]);
    return {
      assignments: records.map(mapRecord),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  },

  async updateStatus(
    id: string,
    input: UpdateTaskAssignmentStatusInput & { completedAt: Date | null },
    audit: TaskAssignmentAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.taskAssignment.update({
        where: { id },
        data: input,
        include: assignmentInclude,
      });
      await writeAudit(tx, audit, "UPDATE", updated.id, updated.status);
      return mapRecord(updated);
    });
  },
};
