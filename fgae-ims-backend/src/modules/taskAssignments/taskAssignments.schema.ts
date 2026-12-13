import { z } from "zod";

const uuid = z.string().uuid();

export const createTaskAssignmentSchema = z
  .object({
    taskId: uuid,
    volunteerAssignmentId: uuid,
  })
  .strict();

export const taskAssignmentIdParamSchema = z.object({
  id: uuid,
});

export const updateTaskAssignmentStatusSchema = z
  .object({
    status: z.enum(["IN_PROGRESS", "COMPLETED"]),
  })
  .strict();

export type CreateTaskAssignmentInput = z.infer<
  typeof createTaskAssignmentSchema
>;

export type UpdateTaskAssignmentStatusInput = z.infer<
  typeof updateTaskAssignmentStatusSchema
>;

export const listTaskAssignmentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]).optional(),
    taskId: uuid.optional(),
    volunteerAssignmentId: uuid.optional(),
  })
  .strict();

export type ListTaskAssignmentsQuery = z.infer<
  typeof listTaskAssignmentsQuerySchema
>;
