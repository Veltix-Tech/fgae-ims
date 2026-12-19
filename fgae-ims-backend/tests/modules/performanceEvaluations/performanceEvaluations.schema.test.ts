import { describe, expect, it } from "vitest";
import {
  createEvaluationSchema,
  reviewEvaluationSchema,
} from "../../../src/modules/performanceEvaluations/performanceEvaluations.schema.js";

const evaluation = {
  overallRating: 1,
  feedback: "Clear and constructive performance feedback.",
};

describe("performance evaluation validation", () => {
  it("accepts integer ratings from 1 through 10", () => {
    for (const overallRating of [1, 10]) {
      expect(
        createEvaluationSchema.safeParse({ ...evaluation, overallRating })
          .success,
      ).toBe(true);
    }
  });

  it("rejects ratings outside the 1 to 10 integer scale", () => {
    for (const overallRating of [0, 11, 5.5]) {
      expect(
        createEvaluationSchema.safeParse({ ...evaluation, overallRating })
          .success,
      ).toBe(false);
    }
  });

  it("requires a reason when management returns an evaluation", () => {
    expect(
      reviewEvaluationSchema.safeParse({
        decision: "RETURNED_FOR_REVISION",
      }).success,
    ).toBe(false);
    expect(
      reviewEvaluationSchema.safeParse({
        decision: "RETURNED_FOR_REVISION",
        notes: "Please add objective feedback.",
      }).success,
    ).toBe(true);
  });
});
