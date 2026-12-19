import { describe, expect, it } from "vitest";
import {
  createTaskProgressSchema,
  reviewTaskProgressSchema,
} from "../../../src/modules/taskProgress/taskProgress.schema.js";

describe("task progress validation", () => {
  it("accepts progress at both endpoints of the percentage scale", () => {
    for (const progressPercent of [0, 100]) {
      expect(
        createTaskProgressSchema.safeParse({
          progressPercent,
          description: "Progress update",
        }).success,
      ).toBe(true);
    }
  });

  it("rejects out-of-range and fractional progress", () => {
    for (const progressPercent of [-1, 101, 10.5]) {
      expect(
        createTaskProgressSchema.safeParse({
          progressPercent,
          description: "Progress update",
        }).success,
      ).toBe(false);
    }
  });

  it("requires a reason when a revision is requested", () => {
    expect(
      reviewTaskProgressSchema.safeParse({
        decision: "REVISION_REQUESTED",
      }).success,
    ).toBe(false);
    expect(
      reviewTaskProgressSchema.safeParse({
        decision: "REVISION_REQUESTED",
        notes: "Please include the missing evidence.",
      }).success,
    ).toBe(true);
  });
});
