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

export const myPaymentHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    status: z
      .enum(["PENDING", "PROCESSING", "VERIFIED", "FAILED", "EXPIRED", "UNKNOWN"])
      .optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(
    (query) => !query.from || !query.to || new Date(query.from) <= new Date(query.to),
    { message: "The from date must be before or equal to the to date", path: ["from"] },
  );

export type MyPaymentHistoryQuery = z.infer<typeof myPaymentHistoryQuerySchema>;
