
import { z } from "zod";
import {
  calculateAge,
  ethiopianDateToGregorian,
  getEthiopiaCurrentDate,
} from "./ethiopianDate.js";

const uniqueUuidArray = z
  .array(z.string().uuid())
  .refine(
    (items) => new Set(items).size === items.length,
    "Duplicate IDs are not allowed"
  );

export const createApplicationSchema = z
  .object({
    firstName: z.string().trim().min(2).max(100),

    lastName: z.string().trim().min(2).max(100),

    grandFatherName: z
      .string()
      .trim()
      .max(50)
      .optional(),

    gender: z.enum(["MALE", "FEMALE"]),

    email: z.string().trim().email().max(254),

    phone: z
      .string()
      .trim()
      .regex(
        /^(?:\+?[1-9]\d{7,14}|0[79]\d{8})$/,
        "Enter a valid phone number"
      ),

    dateOfBirth: z
      .string()
      .transform((value, ctx) => {
        const gregorianDate = ethiopianDateToGregorian(value);

        if (!gregorianDate) {
          ctx.addIssue({
            code: "custom",
            message:
              "Enter a valid Ethiopian date in YYYY/MM/DD format",
          });
          return z.NEVER;
        }

        return gregorianDate;
      })
      .superRefine((value, ctx) => {
        const currentDate = getEthiopiaCurrentDate();

        if (value > currentDate) {
          ctx.addIssue({
            code: "custom",
            message: "Date of birth cannot be in the future",
          });
        } else if (calculateAge(value, currentDate) < 18) {
          ctx.addIssue({
            code: "custom",
            message: "Applicant must be at least 18 years old",
          });
        }
      }),

    preferredBranchId: z.string().uuid(),

    availability: z
      .record(z.string(), z.unknown())
      .optional(),

    skillIds: uniqueUuidArray.default([]),

    interestIds: uniqueUuidArray.default([]),
  })
  .strict();

export type CreateApplicationInput = z.infer<
  typeof createApplicationSchema
>;
