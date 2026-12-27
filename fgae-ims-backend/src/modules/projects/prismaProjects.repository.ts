import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createAuditLog } from "../../utils/audit.js";
import type {
  CreateProjectTaskInput,
  ListProjectsQuery,
  UpdateProjectInput,
  UpdateProjectTaskBodyInput,
} from "./projects.schema.js";
import type {
  CreateProjectRecord,
  ProjectAuditContext,
  ProjectActor,
  ProjectRepository,
} from "./projects.repository.js";
import { canChangeTaskDepartment } from "./projects.workflow.js";

const taskInclude = {
  department: { select: { id: true, code: true, name: true } },
  _count: { select: { assignments: true, supervisorAssignments: true } },
} satisfies Prisma.TaskInclude;

const projectInclude = {
  area: { select: { id: true, name: true, code: true } },
  branch: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, name: true } },
  tasks: { include: taskInclude, orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.ProjectInclude;

const toDate = (value: string | undefined): Date | undefined =>
  value ? new Date(`${value}T00:00:00.000Z`) : undefined;

const toTaskCreate = (task: CreateProjectTaskInput) => ({
  department: { connect: { id: task.departmentId } },
  title: task.title,
  description: task.description ?? null,
  priority: task.priority,
  startDate: toDate(task.startDate) ?? null,
  dueDate: toDate(task.dueDate) ?? null,
  expectedDeliverables: task.expectedDeliverables ?? null,
});

const assertActiveDepartments = async (
  tx: Prisma.TransactionClient,
  departmentIds: readonly string[],
): Promise<void> => {
  const uniqueIds = [...new Set(departmentIds)];
  if (uniqueIds.length === 0) return;

  const count = await tx.department.count({
    where: { id: { in: uniqueIds }, isActive: true },
  });
  if (count !== uniqueIds.length) {
    throw new AppError("Each task must reference an active department", 400);
  }
};

const writeAudit = (
  tx: Prisma.TransactionClient,
  audit: ProjectAuditContext,
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
) =>
  createAuditLog(tx, {
    actorId: audit.actorId,
    action,
    entity,
    entityId,
    ...(audit.request ? { request: audit.request } : {}),
    metadata,
  });

const scopeWhere = (actor: ProjectActor): Prisma.ProjectWhereInput => {
  if (actor.isSuperAdmin) return {};
  const conditions: Prisma.ProjectWhereInput[] = [];
  if (actor.branchIds.length > 0) {
    conditions.push({ branchId: { in: [...actor.branchIds] } });
  }
  if (actor.role !== "PROJECT_MANAGER" && actor.areaIds.length > 0) {
    conditions.push({ areaId: { in: [...actor.areaIds] } });
  }
  return conditions.length > 0 ? { OR: conditions } : { id: { in: [] } };
};

export const prismaProjectRepository: ProjectRepository = {
  async create(
    data: CreateProjectRecord,
    audit: ProjectAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      await assertActiveDepartments(
        tx,
        data.tasks.map((task) => task.departmentId),
      );

      const project = await tx.project.create({
        data: {
          programId: data.programId,
          areaId: data.areaId,
          branchId: data.branchId,
          createdById: data.createdById,
          name: data.name,
          description: data.description ?? null,
          startDate: new Date(`${data.startDate}T00:00:00.000Z`),
          endDate: toDate(data.endDate) ?? null,
          tasks: { create: data.tasks.map(toTaskCreate) },
        },
        include: projectInclude,
      });

      await writeAudit(tx, audit, "CREATE", "PROJECT", project.id, {
        status: project.status,
        taskIds: project.tasks.map((task) => task.id),
      });
      return project;
    });
  },

  async findById(id: string) {
    return prisma.project.findUnique({
      where: { id },
      include: projectInclude,
    });
  },

  async findBranchById(id: string) {
    return prisma.branch.findUnique({
      where: { id },
      select: { id: true, areaId: true, status: true },
    });
  },

  async update(
    id: string,
    data: UpdateProjectInput,
    audit: ProjectAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.project.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) throw new AppError("Project not found", 404);

      const taskChanges = data.tasks ?? [];
      await assertActiveDepartments(
        tx,
        taskChanges.map((task) => task.departmentId),
      );

      const updated = await tx.project.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.startDate !== undefined
            ? { startDate: new Date(`${data.startDate}T00:00:00.000Z`) }
            : {}),
          ...(data.endDate !== undefined
            ? { endDate: toDate(data.endDate) ?? null }
            : {}),
        },
        include: projectInclude,
      });

      for (const task of taskChanges) {
        const values = {
          ...(task.departmentId !== undefined
            ? { departmentId: task.departmentId }
            : {}),
          ...(task.title !== undefined ? { title: task.title } : {}),
          ...(task.description !== undefined
            ? { description: task.description }
            : {}),
          ...(task.priority !== undefined ? { priority: task.priority } : {}),
          ...(task.startDate !== undefined
            ? { startDate: toDate(task.startDate) ?? null }
            : {}),
          ...(task.dueDate !== undefined
            ? { dueDate: toDate(task.dueDate) ?? null }
            : {}),
          ...(task.expectedDeliverables !== undefined
            ? { expectedDeliverables: task.expectedDeliverables }
            : {}),
        };
        if (task.id) {
          const existing = await tx.task.findFirst({
            where: { id: task.id, projectId: id },
            select: {
              id: true,
              departmentId: true,
              _count: { select: { assignments: true } },
            },
          });
          if (!existing) throw new AppError("Project task not found", 404);
          if (
            !canChangeTaskDepartment(
              existing.departmentId,
              task.departmentId,
              existing._count.assignments,
            )
          ) {
            throw new AppError(
              "A task's Department cannot change after volunteers are assigned",
              409,
            );
          }
          await tx.task.update({ where: { id: task.id }, data: values });
        } else {
          await tx.task.create({
            data: {
              project: { connect: { id } },
              ...toTaskCreate({
                departmentId: task.departmentId,
                title: task.title,
                description: task.description,
                priority: task.priority,
                startDate: task.startDate,
                dueDate: task.dueDate,
                expectedDeliverables: task.expectedDeliverables,
              }),
            },
          });
        }
      }

      await writeAudit(tx, audit, "UPDATE", "PROJECT", id, {
        changedFields: Object.keys(data).filter((key) => key !== "tasks"),
        taskChanges: taskChanges.map(({ id: taskId }) => ({
          taskId: taskId ?? null,
          action: taskId ? "UPDATE" : "CREATE",
        })),
      });
      return tx.project.findUniqueOrThrow({
        where: { id },
        include: projectInclude,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async list(query: ListProjectsQuery, actor: ProjectActor) {
        const filters: Prisma.ProjectWhereInput[] = [scopeWhere(actor)];
    if (query.status) filters.push({ status: query.status });
    if (query.areaId) filters.push({ areaId: query.areaId });
    if (query.branchId) filters.push({ branchId: query.branchId });
    if (query.programId) filters.push({ programId: query.programId });
    if (query.search) {
      filters.push({
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { description: { contains: query.search, mode: "insensitive" } },
        ],
      });
    }
    const where: Prisma.ProjectWhereInput = { AND: filters };
    
    const skip = (query.page - 1) * query.limit;
    const [projects, total] = await Promise.all([
      prisma.project.findMany({
        where,
        include: projectInclude,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.project.count({ where }),
    ]);

    return {
      projects,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  },

  async submit(id: string, submittedAt: Date, audit: ProjectAuditContext) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({
        where: { id },
        data: { status: "SUBMITTED", submittedAt },
        include: projectInclude,
      });
      await writeAudit(tx, audit, "UPDATE", "PROJECT", id, {
        previousStatus: "DRAFT_OR_REJECTED",
        status: updated.status,
      });
      return updated;
    });
  },

  async review(
    id: string,
    data: {
      status: "APPROVED" | "REJECTED";
      reviewedById: string;
      reviewedAt: Date;
      rejectionReason?: string;
    },
    audit: ProjectAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({
        where: { id },
        data: {
          status: data.status,
          reviewedById: data.reviewedById,
          reviewedAt: data.reviewedAt,
          rejectionReason: data.rejectionReason ?? null,
        },
        include: projectInclude,
      });
      await writeAudit(
        tx,
        audit,
        data.status === "APPROVED" ? "APPROVE" : "REJECT",
        "PROJECT",
        id,
        { status: updated.status, rejectionReason: data.rejectionReason },
      );
      return updated;
    });
  },

  async createTask(
    projectId: string,
    input: CreateProjectTaskInput,
    audit: ProjectAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      await assertActiveDepartments(tx, [input.departmentId]);
      const task = await tx.task.create({
        data: {
          project: { connect: { id: projectId } },
          ...toTaskCreate(input),
        },
        include: taskInclude,
      });
      await writeAudit(tx, audit, "CREATE", "TASK", task.id, {
        projectId,
        departmentId: task.departmentId,
      });
      return task;
    });
  },

  async updateTask(
    projectId: string,
    taskId: string,
    input: UpdateProjectTaskBodyInput,
    audit: ProjectAuditContext,
  ) {
    return prisma.$transaction(async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId },
        include: { _count: { select: { assignments: true } } },
      });
      if (!task) throw new AppError("Project task not found", 404);
      if (task._count.assignments > 0) {
        throw new AppError(
          "A task with volunteer assignments cannot be edited",
          409,
        );
      }
      if (input.departmentId !== undefined) {
        await assertActiveDepartments(tx, [input.departmentId]);
      }
      const updated = await tx.task.update({
        where: { id: taskId },
        data: {
          ...(input.departmentId !== undefined
            ? { departmentId: input.departmentId }
            : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.startDate !== undefined
            ? { startDate: toDate(input.startDate) ?? null }
            : {}),
          ...(input.dueDate !== undefined
            ? { dueDate: toDate(input.dueDate) ?? null }
            : {}),
          ...(input.expectedDeliverables !== undefined
            ? { expectedDeliverables: input.expectedDeliverables }
            : {}),
        },
        include: taskInclude,
      });
      await writeAudit(tx, audit, "UPDATE", "TASK", taskId, {
        changedFields: Object.keys(input),
      });
      return updated;
    });
  },

  async listTasks(projectId: string) {
    return prisma.task.findMany({
      where: { projectId },
      include: {
        ...taskInclude,
        supervisorAssignments: {
          where: { status: "ACTIVE" },
          select: {
            id: true,
            supervisorId: true,
            assignedAt: true,
            supervisor: {
              select: { id: true, firstName: true, middleName: true, lastName: true },
            },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },
};
