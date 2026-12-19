import { z } from "zod";

const uuid = z.string().uuid();

export const taskAssignmentEvaluationParamSchema = z
  .object({ taskAssignmentId: uuid })
  .strict();

export const evaluationIdParamSchema = z
  .object({ evaluationId: uuid })
  .strict();

export const createEvaluationSchema = z
  .object({
    overallRating: z.number().int().min(1).max(10),
    feedback: z.string().trim().min(10).max(5000),
    strengths: z.string().trim().max(3000).optional(),
    areasForImprovement: z.string().trim().max(3000).optional(),
  })
  .strict();

export const reviewEvaluationSchema = z
  .object({
    decision: z.enum(["CONFIRMED", "RETURNED_FOR_REVISION"]),
    notes: z.string().trim().min(5).max(3000).optional(),
  })
  .strict()
  .refine(
    ({ decision, notes }) =>
      decision !== "RETURNED_FOR_REVISION" || notes !== undefined,
    {
      message: "A reason is required when returning an evaluation",
      path: ["notes"],
    },
  );

export const listEvaluationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    volunteerId: uuid.optional(),
    projectId: uuid.optional(),
    departmentId: uuid.optional(),
    supervisorId: uuid.optional(),
    status: z
      .enum([
        "PENDING_CONFIRMATION",
        "CONFIRMED",
        "RETURNED_FOR_REVISION",
      ])
      .optional(),
    minRating: z.coerce.number().int().min(1).max(10).optional(),
    maxRating: z.coerce.number().int().min(1).max(10).optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
  })
  .strict()
  .refine(
    ({ minRating, maxRating }) =>
      minRating === undefined ||
      maxRating === undefined ||
      minRating <= maxRating,
    { message: "minRating cannot exceed maxRating", path: ["maxRating"] },
  )
  .refine(
    ({ startDate, endDate }) =>
      startDate === undefined ||
      endDate === undefined ||
      startDate <= endDate,
    { message: "startDate cannot be after endDate", path: ["endDate"] },
  );

export type CreateEvaluationInput = z.infer<typeof createEvaluationSchema>;
export type ReviewEvaluationInput = z.infer<typeof reviewEvaluationSchema>;
export type ListEvaluationsQuery = z.infer<
  typeof listEvaluationsQuerySchema
>;
