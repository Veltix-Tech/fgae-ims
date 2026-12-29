import { z } from "zod";

const uuid = z.string().uuid();

export const projectDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date");

export const createProjectTaskSchema = z
  .object({
    departmentId: uuid,
    title: z.string().trim().min(2).max(150),
    description: z.string().trim().max(2000).optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
    startDate: projectDateSchema.optional(),
    dueDate: projectDateSchema.optional(),
    expectedDeliverables: z.string().trim().max(5000).optional(),
  })
  .strict();

export const updateProjectTaskSchema = createProjectTaskSchema
  .extend({ id: uuid.optional() })
  .strict();

export const updateProjectTaskBodySchema = createProjectTaskSchema
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one task field must be provided",
  });

export const createProjectSchema = z
  .object({
    programId: uuid,
    branchId: uuid,
    areaId: uuid.optional(),
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(5000).optional(),
    startDate: projectDateSchema,
    endDate: projectDateSchema.optional(),
    tasks: z.array(createProjectTaskSchema).min(1).max(100),
  })
  .strict()
  .refine(
    ({ startDate, endDate }) => endDate === undefined || endDate >= startDate,
    {
      message: "Project end date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateProjectTaskInput = z.infer<typeof createProjectTaskSchema>;

export const projectIdParamSchema = z.object({
  projectId: uuid,
});

export const projectTaskParamSchema = z.object({
  projectId: uuid,
  taskId: uuid,
});

export const reviewProjectSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    rejectionReason: z.string().trim().min(5).max(1000).optional(),
  })
  .strict()
  .refine(
    ({ decision, rejectionReason }) =>
      decision !== "REJECT" || rejectionReason !== undefined,
    {
      message: "A rejection reason is required",
      path: ["rejectionReason"],
    },
  );

export type ReviewProjectInput = z.infer<typeof reviewProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(5000).optional(),
    startDate: projectDateSchema.optional(),
    endDate: projectDateSchema.optional(),
    tasks: z.array(updateProjectTaskSchema).min(1).max(100).optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided",
  )
  .refine(
    ({ startDate, endDate }) =>
      startDate === undefined || endDate === undefined || endDate >= startDate,
    {
      message: "Project end date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type UpdateProjectTaskInput = z.infer<typeof updateProjectTaskSchema>;
export type UpdateProjectTaskBodyInput = z.infer<
  typeof updateProjectTaskBodySchema
>;

export const listProjectsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z
      .enum([
        "DRAFT",
        "SUBMITTED",
        "APPROVED",
        "REJECTED",
        "ACTIVE",
        "COMPLETED",
        "CANCELLED",
      ])
      .optional(),
    areaId: uuid.optional(),
    branchId: uuid.optional(),
    programId: uuid.optional(),
    search: z.string().trim().max(150).optional(),
  })
  .strict();

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

export const approveProjectSchema = z
  .object({ decision: z.literal("APPROVE").optional() })
  .strict()
  .optional()
  .default({});

export const rejectProjectSchema = z
  .object({
    decision: z.literal("REJECT").optional(),
    rejectionReason: z.string().trim().min(5).max(1000),
  })
  .strict();