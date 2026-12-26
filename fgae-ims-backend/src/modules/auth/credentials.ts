import { randomInt } from "node:crypto";

import type { BuiltInRole } from "@prisma/client";

const ROLE_PREFIX: Record<BuiltInRole, string> = {
  SUPER_ADMIN: "sa",
  AREA_MANAGER: "am",
  PROJECT_MANAGER: "pm",
  BRANCH_MANAGER: "bm",
  VOLUNTEER_MANAGER: "vmg",
  FIELD_SUPERVISOR: "fs",
  HR_OFFICER: "hr",
  FINANCE_OFFICER: "fo",
  VOLUNTEER: "vol",
};

/**
 * Generates a role-based username.
 * The sequence number must come from a database-safe
 * sequence generator to prevent duplicate usernames.
 */
export const generateUsername = (
  role: BuiltInRole,
  sequence: number,
): string => {
  if (!Number.isSafeInteger(sequence) || sequence < 0) {
    throw new Error("Invalid username sequence");
  }

  const prefix = ROLE_PREFIX[role];

  return `${prefix}-${String(sequence).padStart(3, "0")}`;
};

/**
 * Generates a temporary six-digit numeric password.
 */
export const generateTemporaryPassword = (): string => {
  return String(randomInt(100000, 1000000));
};

/**
 * Validates a six-digit numeric temporary password.
 */
export const isValidTemporaryPassword = (password: string): boolean => {
  return /^\d{6}$/.test(password);
};
