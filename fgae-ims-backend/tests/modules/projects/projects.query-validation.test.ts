import { describe, expect, it } from "vitest";
import {
  listProjectsQuerySchema,
  updateProjectSchema,
} from "../../../src/modules/projects/projects.schema.js";

describe("Project update validation", () => {
  it("accepts a valid name update", () => {
    expect(
      updateProjectSchema.safeParse({ name: "New project name" }).success,
    ).toBe(true);
  });

  it("rejects an empty update", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
  });

  it("rejects an invalid project name", () => {
    expect(updateProjectSchema.safeParse({ name: "A" }).success).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(
      updateProjectSchema.safeParse({
        startDate: "2026-12-20",
        endDate: "2026-12-10",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(
      updateProjectSchema.safeParse({ unknownField: "value" }).success,
    ).toBe(false);
  });
});

describe("Project list query validation", () => {
  it("uses default pagination", () => {
    expect(listProjectsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
  });

  it("accepts valid filters", () => {
    expect(
      listProjectsQuerySchema.safeParse({
        page: "2",
        limit: "50",
        status: "ACTIVE",
        search: "health",
      }).success,
    ).toBe(true);
  });

  it("rejects a limit above 100", () => {
    expect(listProjectsQuerySchema.safeParse({ limit: "101" }).success).toBe(
      false,
    );
  });

  it("rejects an invalid status", () => {
    expect(
      listProjectsQuerySchema.safeParse({ status: "UNKNOWN" }).success,
    ).toBe(false);
  });
});
