import { z } from "zod";

export const auditLogIdParamSchema = z.object({
  id: z.string().uuid("Invalid audit log ID"),
});

export const auditLogListQuerySchema = z
  .object({
    actorId: z.string().uuid("Invalid actor ID").optional(),
    action: z.string().trim().min(1).max(120).optional(),
    entity: z.string().trim().min(1).max(100).optional(),
    entityId: z.string().trim().min(1).max(100).optional(),
    startDate: z.string().datetime({ offset: true }).optional(),
    endDate: z.string().datetime({ offset: true }).optional(),
    requestId: z.string().trim().min(1).max(200).optional(),
    httpMethod: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (value) =>
      !value.startDate ||
      !value.endDate ||
      new Date(value.startDate) <= new Date(value.endDate),
    { message: "startDate must be before or equal to endDate", path: ["endDate"] },
  );
