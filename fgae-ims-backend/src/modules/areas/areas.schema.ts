import { z } from "zod";

export const areaStatusSchema = z.enum([
  "ACTIVE",
  "INACTIVE",
]);

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

const optionalEmail = z
  .string()
  .trim()
  .email("Invalid email address")
  .max(255)
  .nullable()
  .optional();

// CREATE AREA
export const createAreaSchema = z.object({
  organizationId: z.string().uuid("Invalid organization ID"),
  name: z.string().trim().min(1, "Name is required").max(150),
  code: z.string().trim().min(1, "Code is required").max(50),
  description: optionalText(1000),
  officeAddress: optionalText(1000),
  email: optionalEmail,
  phone: optionalText(30),
  status: areaStatusSchema.optional(),
});

// UPDATE AREA
export const updateAreaSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  code: z.string().trim().min(1).max(50).optional(),
  description: optionalText(1000),
  officeAddress: optionalText(1000),
  email: optionalEmail,
  phone: optionalText(30),
  status: areaStatusSchema.optional(),
});

// AREA ID
export const areaIdSchema = z.object({
  id: z.string().uuid("Invalid area ID"),
});

// TYPES
export type CreateAreaInput = z.infer<typeof createAreaSchema>;
export type UpdateAreaInput = z.infer<typeof updateAreaSchema>;
