import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

export const projectRequestIdParamsSchema = z.object({ id: uuid });

export const listProjectRequestsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const rejectProjectRequestSchema = z.object({
  rejectionReason: z.string().trim().min(1).max(2000),
});

export const approveProjectRequestSchema = z
  .object({
    branchId: uuid,
    healthFacilityId: uuid.optional(),
    supervisorId: uuid,
    startDate: date,
    endDate: date.optional(),
  })
  .refine(
    ({ startDate, endDate }) => !endDate || endDate >= startDate,
    { message: "End date cannot be earlier than start date", path: ["endDate"] },
  );

export type ListProjectRequestsQuery = z.infer<
  typeof listProjectRequestsQuerySchema
>;
export type ApproveProjectRequestInput = z.infer<
  typeof approveProjectRequestSchema
>;
