import { z } from "zod";

const uuid = z.string().uuid();

export const attendanceDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date");

export const attendanceStatusSchema = z.enum([
  "PRESENT",
  "ABSENT",
  "LATE",
  "EXCUSED",
]);

export const verificationStatusSchema = z.enum([
  "PENDING",
  "VERIFIED",
  "REJECTED",
]);

export const markVolunteerAttendanceSchema = z
  .object({
    assignmentId: uuid,
  })
  .strict();

export type MarkVolunteerAttendanceInput = z.infer<
  typeof markVolunteerAttendanceSchema
>;

export const updateVolunteerAttendanceSchema = z
  .object({
    status: attendanceStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one permitted field must be provided",
  });

export type UpdateVolunteerAttendanceInput = z.infer<
  typeof updateVolunteerAttendanceSchema
>;

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listVolunteerAttendanceQuerySchema = paginationSchema
  .extend({
    assignmentId: uuid.optional(),
    volunteerId: uuid.optional(),
    projectId: uuid.optional(),
    branchId: uuid.optional(),
    healthFacilityId: uuid.optional(),
    supervisorId: uuid.optional(),
    activityDate: attendanceDateSchema.optional(),
    startDate: attendanceDateSchema.optional(),
    endDate: attendanceDateSchema.optional(),
    status: attendanceStatusSchema.optional(),
    verificationStatus: verificationStatusSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      value.startDate <= value.endDate,
    {
      message: "End date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type ListVolunteerAttendanceQuery = z.infer<
  typeof listVolunteerAttendanceQuerySchema
>;

export const volunteerAttendanceQuerySchema = paginationSchema
  .extend({
    projectId: uuid.optional(),
    assignmentId: uuid.optional(),
    startDate: attendanceDateSchema.optional(),
    endDate: attendanceDateSchema.optional(),
    status: attendanceStatusSchema.optional(),
    verificationStatus: verificationStatusSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      value.startDate <= value.endDate,
    {
      message: "End date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type VolunteerAttendanceQuery = z.infer<
  typeof volunteerAttendanceQuerySchema
>;

export const myVolunteerAttendanceQuerySchema = paginationSchema
  .extend({
    startDate: attendanceDateSchema.optional(),
    endDate: attendanceDateSchema.optional(),
    status: attendanceStatusSchema.optional(),
    verificationStatus: verificationStatusSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      value.startDate <= value.endDate,
    {
      message: "End date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type MyVolunteerAttendanceQuery = z.infer<
  typeof myVolunteerAttendanceQuerySchema
>;

export const projectAttendanceQuerySchema = paginationSchema
  .extend({
    volunteerId: uuid.optional(),
    assignmentId: uuid.optional(),
    branchId: uuid.optional(),
    startDate: attendanceDateSchema.optional(),
    endDate: attendanceDateSchema.optional(),
    status: attendanceStatusSchema.optional(),
    verificationStatus: verificationStatusSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      value.startDate <= value.endDate,
    {
      message: "End date cannot be earlier than start date",
      path: ["endDate"],
    },
  );

export type ProjectAttendanceQuery = z.infer<
  typeof projectAttendanceQuerySchema
>;

export const attendanceIdParamSchema = z.object({
  id: uuid,
  activityDate: attendanceDateSchema,
});

export const attendanceIdOnlyParamSchema = z.object({
  id: uuid,
});

export const volunteerIdParamSchema = z.object({
  volunteerId: uuid,
});

export const projectIdParamSchema = z.object({
  projectId: uuid,
});
