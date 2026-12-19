import { z } from "zod";

const uuid = z.string().uuid();

export const taskIdParamSchema = z.object({ taskId: uuid }).strict();

export const assignTaskSupervisorSchema = z
  .object({
    supervisorId: uuid,
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export type AssignTaskSupervisorInput = z.infer<
  typeof assignTaskSupervisorSchema
>;
