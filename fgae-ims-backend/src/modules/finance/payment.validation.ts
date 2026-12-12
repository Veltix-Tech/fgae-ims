import { z } from "zod";

const dateFilter = z.iso.datetime({ offset: true });

export const paymentListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),

    status: z
      .enum([
        "PENDING",
        "PROCESSING",
        "VERIFIED",
        "FAILED",
        "EXPIRED",
        "UNKNOWN",
      ])
      .optional(),

    search: z.string().trim().max(100).optional(),

    from: dateFilter.optional(),
    to: dateFilter.optional(),
  })
  .refine(
    (query) =>
      !query.from || !query.to || new Date(query.from) <= new Date(query.to),
    {
      message: "The from date must be before or equal to the to date",
      path: ["from"],
    },
  );

export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;
