import { z } from "zod";

export const applicationIdParamsSchema = z.object({
  applicationId: z.string().uuid(),
});

export const paymentReferenceParamsSchema = z.object({
  applicationId: z.string().uuid(),
  paymentReference: z.string().min(20).max(100),
});

export const paymentIdParamsSchema = z.object({
  paymentId: z.string().uuid(),
});

export const createPaymentRequestSchema = z
  .object({
    departmentId: z.string().uuid(),
  })
  .strict();

export type CreatePaymentRequestInput = z.infer<
  typeof createPaymentRequestSchema
>;
