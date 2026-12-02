import { z } from "zod";

export const organizationStatusSchema = z.enum([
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

// ORGANIZATION SCHEMAS

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  code: z.string().trim().min(1, "Code is required").max(50),
  description: optionalText(1000),
  email: optionalEmail,
  phone: optionalText(30),
  website: optionalText(255),
  address: optionalText(500),
  status: organizationStatusSchema.optional(),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  code: z.string().trim().min(1).max(50).optional(),
  description: optionalText(1000),
  email: optionalEmail,
  phone: optionalText(30),
  website: optionalText(255),
  address: optionalText(500),
  status: organizationStatusSchema.optional(),
});

// BRANCH SCHEMAS

export const createBranchSchema = z.object({
  areaId: z.string().uuid("Invalid area ID"),
  name: z.string().trim().min(1, "Name is required").max(150),
  code: z.string().trim().min(1, "Code is required").max(50),
  description: optionalText(1000),
  address: optionalText(500),
  email: optionalEmail,
  phone: optionalText(30),
  status: organizationStatusSchema.optional(),
});

export const updateBranchSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  code: z.string().trim().min(1).max(50).optional(),
  description: optionalText(1000),
  address: optionalText(500),
  email: optionalEmail,
  phone: optionalText(30),
  status: organizationStatusSchema.optional(),
});

// ID SCHEMAS

export const organizationIdSchema = z.object({
  id: z.string().uuid("Invalid organization ID"),
});

export const branchIdSchema = z.object({
  id: z.string().uuid("Invalid branch ID"),
});

// TYPES

export type CreateOrganizationInput = z.infer<
  typeof createOrganizationSchema
>;

export type UpdateOrganizationInput = z.infer<
  typeof updateOrganizationSchema
>;

export type CreateBranchInput = z.infer<
  typeof createBranchSchema
>;

export type UpdateBranchInput = z.infer<
  typeof updateBranchSchema
>;
