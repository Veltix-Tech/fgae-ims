import { z } from "zod";

export const createAllowanceSchema = z.object({
  amount: z.number().finite().positive(),
  currency: z.string().trim().length(3).toUpperCase(),
  reason: z.string().trim().min(5).max(1000),
  volunteerAssignmentId: z.string().uuid().optional(),
});

export const rejectAllowanceSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});

export type CreateAllowanceRequest = z.infer<typeof createAllowanceSchema>;

export type RejectAllowanceRequest = z.infer<typeof rejectAllowanceSchema>;
