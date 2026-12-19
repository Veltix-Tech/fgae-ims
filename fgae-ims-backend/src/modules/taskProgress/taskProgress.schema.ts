import { z } from "zod";

const uuid = z.string().uuid();

export const taskAssignmentIdParamSchema = z
  .object({ taskAssignmentId: uuid })
  .strict();

export const taskProgressIdParamSchema = z
  .object({ submissionId: uuid })
  .strict();

export const taskEvidenceIdParamSchema = z
  .object({ evidenceId: uuid })
  .strict();

export const createTaskProgressSchema = z
  .object({
    progressPercent: z.number().int().min(0).max(100),
    description: z.string().trim().min(3).max(5000),
    workCompleted: z.string().trim().max(5000).optional(),
    challenges: z.string().trim().max(5000).optional(),
  })
  .strict();

export const reviewTaskProgressSchema = z
  .object({
    decision: z.enum(["APPROVED", "REVISION_REQUESTED"]),
    notes: z.string().trim().min(5).max(3000).optional(),
  })
  .strict()
  .refine(
    ({ decision, notes }) =>
      decision !== "REVISION_REQUESTED" || notes !== undefined,
    {
      message: "A reason is required when requesting a revision",
      path: ["notes"],
    },
  );

export type CreateTaskProgressInput = z.infer<typeof createTaskProgressSchema>;
export type ReviewTaskProgressInput = z.infer<
  typeof reviewTaskProgressSchema
>;
