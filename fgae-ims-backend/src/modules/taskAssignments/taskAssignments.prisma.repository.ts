import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import type {
  CreateTaskAssignmentInput,
  UpdateTaskAssignmentStatusInput,
} from "./taskAssignments.schema.js";
import type {
  TaskAssignmentActor,
  TaskAssignmentListQuery,
  TaskAssignmentRecord,
  TaskAssignmentRepository,
} from "./taskAssignments.repository.js";

import { AppError } from "../../utils/AppError.js";

const assignmentInclude = {
  task: {
    select: {
      id: true,
      projectId: true,
      project: { select: { status: true } },
    },
  },
  volunteerAssignment: {
    select: {
      id: true,
      projectId: true,
      status: true,
      branchId: true,
      branch: { select: { areaId: true } },
      volunteer: {
        select: {
          person: {
            select: {
              user: { select: { id: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.TaskAssignmentInclude;

type DbAssignment = Prisma.TaskAssignmentGetPayload<{
  include: typeof assignmentInclude;
}>;

const toRecord = (record: DbAssignment): TaskAssignmentRecord => ({
  id: record.id,
  taskId: record.taskId,
  volunteerAssignmentId: record.volunteerAssignmentId,
  assignedById: record.assignedById,
  status: record.status,
  assignedAt: record.assignedAt,
  completedAt: record.completedAt,
  volunteerUserId: record.volunteerAssignment.volunteer.person.user?.id ?? "",
  branchId: record.volunteerAssignment.branchId,
  areaId: record.volunteerAssignment.branch.areaId,
  projectId: record.volunteerAssignment.projectId,
});

export const taskAssignmentPrismaRepository: TaskAssignmentRepository = {
  async findTask(taskId) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        projectId: true,
        project: { select: { status: true } },
      },
    });

    if (!task) return null;

    return {
      id: task.id,
      projectId: task.projectId,
      projectStatus: task.project.status,
    };
  },

  async findDeployment(volunteerAssignmentId) {
    const deployment = await prisma.volunteerAssignment.findUnique({
      where: { id: volunteerAssignmentId },
      select: {
        id: true,
        projectId: true,
        status: true,
        branchId: true,
        branch: { select: { areaId: true } },
        volunteer: {
          select: {
            person: {
              select: {
                user: { select: { id: true } },
              },
            },
          },
        },
      },
    });

    if (!deployment) return null;

    return {
      id: deployment.id,
      projectId: deployment.projectId,
      status: deployment.status,
      branchId: deployment.branchId,
      areaId: deployment.branch.areaId,
      volunteerUserId: deployment.volunteer.person.user?.id ?? "",
    };
  },

  async exists(taskId, volunteerAssignmentId) {
    const existing = await prisma.taskAssignment.findUnique({
      where: {
        taskId_volunteerAssignmentId: {
          taskId,
          volunteerAssignmentId,
        },
      },
      select: { id: true },
    });

    return existing !== null;
  },

  async create(input: CreateTaskAssignmentInput & { assignedById: string }) {
    try {
      const record = await prisma.taskAssignment.create({
        data: {
          taskId: input.taskId,
          volunteerAssignmentId: input.volunteerAssignmentId,
          assignedById: input.assignedById,
        },
        include: assignmentInclude,
      });

      return toRecord(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          "This task is already assigned to this volunteer",
          409,
        );
      }

      throw error;
    }
  },

  async findById(id) {
    const record = await prisma.taskAssignment.findUnique({
      where: { id },
      include: assignmentInclude,
    });

    return record ? toRecord(record) : null;
  },

  async list(query: TaskAssignmentListQuery, actor: TaskAssignmentActor) {
    const where: Prisma.TaskAssignmentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.taskId ? { taskId: query.taskId } : {}),
      ...(query.volunteerAssignmentId
        ? { volunteerAssignmentId: query.volunteerAssignmentId }
        : {}),
    };

    if (!actor.isSuperAdmin) {
      if (actor.role === "VOLUNTEER") {
        where.volunteerAssignment = {
          volunteer: {
            person: {
              user: { is: { id: actor.userId } },
            },
          },
        };
      } else {
        const scopeConditions: Prisma.TaskAssignmentWhereInput[] = [];

        if (actor.branchIds.length > 0) {
          scopeConditions.push({
            volunteerAssignment: {
              branchId: { in: [...actor.branchIds] },
            },
          });
        }

        if (actor.areaIds.length > 0) {
          scopeConditions.push({
            volunteerAssignment: {
              branch: {
                areaId: { in: [...actor.areaIds] },
              },
            },
          });
        }

        if (scopeConditions.length === 0) {
          return {
            data: [],
            pagination: {
              page: query.page,
              limit: query.limit,
              total: 0,
              totalPages: 0,
            },
          };
        }

        where.AND = [
          ...((where.AND as Prisma.TaskAssignmentWhereInput[] | undefined) ??
            []),
          { OR: scopeConditions },
        ];
      }
    }

    const skip = (query.page - 1) * query.limit;

    const [records, total] = await prisma.$transaction([
      prisma.taskAssignment.findMany({
        where,
        include: assignmentInclude,
        orderBy: { assignedAt: "desc" },
        skip,
        take: query.limit,
      }),
      prisma.taskAssignment.count({ where }),
    ]);

    return {
      data: records.map(toRecord),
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
    input: UpdateTaskAssignmentStatusInput & {
      completedAt: Date | null;
      expectedStatus: TaskAssignmentRecord["status"];
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const result = await tx.taskAssignment.updateMany({
        where: {
          id,
          status: input.expectedStatus,
        },
        data: {
          status: input.status,
          completedAt: input.completedAt,
        },
      });

      if (result.count === 0) {
        throw new AppError(
          "Task assignment status changed. Refresh and try again.",
          409,
        );
      }

      const record = await tx.taskAssignment.findUnique({
        where: { id },
        include: assignmentInclude,
      });

      if (!record) {
        throw new AppError("Task assignment not found", 404);
      }

      return toRecord(record);
    });
  },
};
