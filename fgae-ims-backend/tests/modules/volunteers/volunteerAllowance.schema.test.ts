import { describe, expect, it } from "vitest";

import { volunteerAllowanceSubmissionSchema } from "../../../src/modules/volunteers/volunteerAllowance.schema.js";

const valid = {
  volunteerAssignmentId: "550e8400-e29b-41d4-a716-446655440000",
  amount: 1500,
  currency: "ETB",
  reason: "Transportation and field activity expenses",
};

describe("volunteer allowance submission schema", () => {
  it("accepts a valid assignment-bound request", () => {
    expect(volunteerAllowanceSubmissionSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    { amount: 0 },
    { amount: -10 },
    { currency: "USDOLLAR" },
    { reason: "bad" },
    { volunteerId: "550e8400-e29b-41d4-a716-446655440001" },
    { requestedById: "550e8400-e29b-41d4-a716-446655440001" },
  ])("rejects invalid or spoofable field %#", (override) => {
    expect(
      volunteerAllowanceSubmissionSchema.safeParse({ ...valid, ...override }).success,
    ).toBe(false);
  });
});
