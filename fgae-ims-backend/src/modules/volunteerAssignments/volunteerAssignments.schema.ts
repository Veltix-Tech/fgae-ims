import { z } from "zod";

const uuid = z.string().uuid();
const assignmentStatus = z.enum([
  "ACTIVE",
  "COMPLETED",
  "TERMINATED",
]);

export const assignmentDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date");

export const createVolunteerAssignmentSchema = z
  .object({
    volunteerId: uuid,
    projectId: uuid,
    branchId: uuid,
    healthFacilityId: uuid.optional(),
    supervisorId: uuid,
    startDate: assignmentDateSchema,
    endDate: assignmentDateSchema.optional(),
  })
  .strict()
  .refine(
    ({ startDate, endDate }) =>
      endDate === undefined || endDate >= startDate,
    {
      message: "End date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type CreateVolunteerAssignmentInput = z.infer<
  typeof createVolunteerAssignmentSchema
>;

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listVolunteerAssignmentsQuerySchema =
  paginationQuerySchema
    .extend({
      volunteerId: uuid.optional(),
      projectId: uuid.optional(),
      branchId: uuid.optional(),
      healthFacilityId: uuid.optional(),
      supervisorId: uuid.optional(),
      status: assignmentStatus.optional(),
      startDate: assignmentDateSchema.optional(),
      endDate: assignmentDateSchema.optional(),
    })
    .strict();

export const relatedAssignmentsQuerySchema =
  paginationQuerySchema
    .extend({
      status: assignmentStatus.optional(),
    })
    .strict();

export type ListVolunteerAssignmentsQuery = z.infer<
  typeof listVolunteerAssignmentsQuerySchema
>;
export type RelatedAssignmentsQuery = z.infer<
  typeof relatedAssignmentsQuerySchema
>;

export const updateVolunteerAssignmentSchema = z
  .object({
    supervisorId: uuid.optional(),
    branchId: uuid.optional(),
    healthFacilityId: uuid.nullable().optional(),
    startDate: assignmentDateSchema.optional(),
    endDate: assignmentDateSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one permitted field must be provided",
  });

export type UpdateVolunteerAssignmentInput = z.infer<
  typeof updateVolunteerAssignmentSchema
>;

export const assignmentIdParamSchema = z.object({
  id: uuid,
});

export const projectIdParamSchema = z.object({
  projectId: uuid,
});

export const supervisorIdParamSchema = z.object({
  supervisorId: uuid,
});

export const terminateVolunteerAssignmentBodySchema = z
  .object({})
  .strict()
  .optional()
  .default({});
