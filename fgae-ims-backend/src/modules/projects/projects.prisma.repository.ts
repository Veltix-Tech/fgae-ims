import { Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import type {
  CreateProjectInput,
  UpdateProjectInput,
  ListProjectsQuery,
} from "./projects.schema.js";
import type { ProjectActor, ProjectRepository } from "./projects.repository.js";

const projectInclude = {
  program: true,
  area: true,
  tasks: true,
} satisfies Prisma.ProjectInclude;

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

const repository: ProjectRepository = {
  async create(data: CreateProjectInput & { createdById: string }) {
    return prisma.project.create({
      data: {
        programId: data.programId,
        areaId: data.areaId,
        createdById: data.createdById,
        name: data.name,
        description: data.description ?? null,
        startDate: toDate(data.startDate),
        endDate: data.endDate ? toDate(data.endDate) : null,
        tasks: {
          create: data.tasks.map((task) => ({
            title: task.title,
            description: task.description ?? null,
            dueDate: task.dueDate ? toDate(task.dueDate) : null,
          })),
        },
      },
      include: projectInclude,
    });
  },

  async findById(id: string) {
    return prisma.project.findUnique({
      where: { id },
      include: projectInclude,
    });
  },

  async update(id: string, data: UpdateProjectInput) {
    return prisma.$transaction(async (tx) => {
      const { tasks, ...fields } = data;

      return tx.project.update({
        where: { id },
        data: {
          ...(fields.name !== undefined && { name: fields.name }),
          ...(fields.description !== undefined && {
            description: fields.description,
          }),
          ...(fields.startDate !== undefined && {
            startDate: toDate(fields.startDate),
          }),
          ...(fields.endDate !== undefined && {
            endDate: fields.endDate ? toDate(fields.endDate) : null,
          }),
          ...(tasks !== undefined && {
            tasks: {
              deleteMany: {},
              create: tasks.map((task) => ({
                title: task.title,
                description: task.description ?? null,
                dueDate: task.dueDate ? toDate(task.dueDate) : null,
              })),
            },
          }),
        },
        include: projectInclude,
      });
    });
  },

  async list(query: ListProjectsQuery, actor: ProjectActor) {
    const conditions: Prisma.ProjectWhereInput[] = [];

    if (!actor.isSuperAdmin) {
      conditions.push({ areaId: { in: [...actor.areaIds] } });
    }

    if (query.areaId) conditions.push({ areaId: query.areaId });
    if (query.programId) conditions.push({ programId: query.programId });
    if (query.status) conditions.push({ status: query.status });

    if (query.search) {
      conditions.push({
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { description: { contains: query.search, mode: "insensitive" } },
        ],
      });
    }

    const where: Prisma.ProjectWhereInput = { AND: conditions };
    const skip = (query.page - 1) * query.limit;

    const [data, total] = await prisma.$transaction([
      prisma.project.findMany({
        where,
        include: projectInclude,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
      prisma.project.count({ where }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  },

  async submit(id: string, submittedAt: Date) {
    return prisma.project.update({
      where: { id },
      data: { status: "SUBMITTED", submittedAt },
      include: projectInclude,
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
  ) {
    return prisma.project.update({
      where: { id },
      data: {
        status: data.status,
        reviewedById: data.reviewedById,
        reviewedAt: data.reviewedAt,
        rejectionReason: data.rejectionReason ?? null,
      },
      include: projectInclude,
    });
  },
};

export default repository;
