import { afterEach, describe, expect, it, vi } from "vitest";

import { createApplicationSchema } from "../../../src/modules/volunteers/volunteers.schema.js";

const validApplication = {
  firstName: "Aster",
  lastName: "Example",
  gender: "FEMALE",
  email: "aster@example.com",
  phone: "0912345678",
  dateOfBirth: "2010/05/15",
  departmentId: "550e8400-e29b-41d4-a716-446655440002",
  preferredBranchId: "550e8400-e29b-41d4-a716-446655440001",
};

afterEach(() => {
  vi.useRealTimers();
});

describe("volunteer application date of birth", () => {
  it("returns the Gregorian date after validating Ethiopian input", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2036-01-23T12:00:00.000Z"));

    const result = createApplicationSchema.safeParse(validApplication);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.dateOfBirth).toBe("2018-01-23");
    }
  });

  it("rejects a future date of birth", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2018-01-22T12:00:00.000Z"));

    const result = createApplicationSchema.safeParse(validApplication);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "Date of birth cannot be in the future",
      );
    }
  });

  it("accepts applicants on their 18th birthday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2036-01-23T12:00:00.000Z"));

    expect(createApplicationSchema.safeParse(validApplication).success).toBe(
      true,
    );
  });

  it("rejects applicants who have not yet turned 18", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2036-01-22T12:00:00.000Z"));

    const result = createApplicationSchema.safeParse(validApplication);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "Applicant must be at least 18 years old",
      );
    }
  });

  it("rejects invalid Ethiopian dates", () => {
    const result = createApplicationSchema.safeParse({
      ...validApplication,
      dateOfBirth: "2010/13/06",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "Enter a valid Ethiopian date in YYYY/MM/DD format",
      );
    }
  });
});
