import { describe, expect, it } from "vitest";
import { listTaskAssignmentsQuerySchema } from "../../../src/modules/taskAssignments/taskAssignments.schema.js";

describe("Task assignment list query validation", () => {
  it("uses default pagination", () => {
    expect(listTaskAssignmentsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
  });

  it("accepts valid pagination and status filters", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        page: "2",
        limit: "50",
        status: "IN_PROGRESS",
      }).success,
    ).toBe(true);
  });

  it("accepts task and volunteer deployment filters", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        taskId: "550e8400-e29b-41d4-a716-446655440000",
        volunteerAssignmentId: "550e8400-e29b-41d4-a716-446655440001",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid status", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        status: "CANCELLED",
      }).success,
    ).toBe(false);
  });

  it("rejects limits above 100", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        limit: "101",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid UUIDs", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        taskId: "invalid-id",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown query parameters", () => {
    expect(
      listTaskAssignmentsQuerySchema.safeParse({
        unknown: "value",
      }).success,
    ).toBe(false);
  });
});
