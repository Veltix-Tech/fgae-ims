import { describe, expect, it } from "vitest";
import {
  canAssignTask,
  canUpdateTaskStatus,
  canVolunteerUpdateTask,
  canSupervisorAssignTask,
  isTaskAssignmentDuplicate,
} from "../../../src/modules/taskAssignments/taskAssignments.workflow.js";
import {
  createTaskAssignmentSchema,
  updateTaskAssignmentStatusSchema,
} from "../../../src/modules/taskAssignments/taskAssignments.schema.js";

describe("Task assignment validation", () => {
  it("accepts valid task assignment data", () => {
    expect(
      createTaskAssignmentSchema.safeParse({
        taskId: "550e8400-e29b-41d4-a716-446655440000",
        volunteerAssignmentId: "550e8400-e29b-41d4-a716-446655440001",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid UUIDs", () => {
    expect(
      createTaskAssignmentSchema.safeParse({
        taskId: "invalid",
        volunteerAssignmentId: "invalid",
      }).success,
    ).toBe(false);
  });

  it("accepts IN_PROGRESS status", () => {
    expect(
      updateTaskAssignmentStatusSchema.safeParse({
        status: "IN_PROGRESS",
      }).success,
    ).toBe(true);
  });

  it("accepts COMPLETED status", () => {
    expect(
      updateTaskAssignmentStatusSchema.safeParse({
        status: "COMPLETED",
      }).success,
    ).toBe(true);
  });

  it("rejects PENDING as a volunteer status update", () => {
    expect(
      updateTaskAssignmentStatusSchema.safeParse({
        status: "PENDING",
      }).success,
    ).toBe(false);
  });
});

describe("Task assignment workflow", () => {
  it("allows assignment to an active project and deployment", () => {
    expect(canAssignTask("ACTIVE", "ACTIVE")).toBe(true);
  });

  it("rejects assignment to an unapproved project", () => {
    expect(canAssignTask("APPROVED", "ACTIVE")).toBe(false);
  });

  it("rejects assignment to an inactive deployment", () => {
    expect(canAssignTask("ACTIVE", "COMPLETED")).toBe(false);
  });

  it("allows starting a pending task", () => {
    expect(canUpdateTaskStatus("PENDING", "IN_PROGRESS")).toBe(true);
  });

  it("allows completing an in-progress task", () => {
    expect(canUpdateTaskStatus("IN_PROGRESS", "COMPLETED")).toBe(true);
  });

  it("prevents reopening a completed task", () => {
    expect(canUpdateTaskStatus("COMPLETED", "IN_PROGRESS")).toBe(false);
  });

  it("prevents completing a task before it is started", () => {
    expect(canUpdateTaskStatus("PENDING", "COMPLETED")).toBe(false);
  });

  it("prevents moving a completed task back to in progress", () => {
    expect(canUpdateTaskStatus("COMPLETED", "IN_PROGRESS")).toBe(false);
  });
});

describe("Task assignment ownership and scope rules", () => {
  it("allows a volunteer to update their own task", () => {
    expect(
      canVolunteerUpdateTask(
        "volunteer-1",
        "volunteer-1",
        "PENDING",
        "IN_PROGRESS",
      ),
    ).toBe(true);
  });

  it("denies a volunteer from updating another volunteer's task", () => {
    expect(
      canVolunteerUpdateTask(
        "volunteer-1",
        "volunteer-2",
        "PENDING",
        "IN_PROGRESS",
      ),
    ).toBe(false);
  });

  it("allows a supervisor assigned to the deployment branch", () => {
    expect(
      canSupervisorAssignTask([], ["branch-1"], "area-1", "branch-1"),
    ).toBe(true);
  });

  it("allows a supervisor assigned to the deployment area", () => {
    expect(canSupervisorAssignTask(["area-1"], [], "area-1", "branch-2")).toBe(
      true,
    );
  });

  it("denies a supervisor outside the deployment scope", () => {
    expect(
      canSupervisorAssignTask(["area-2"], ["branch-2"], "area-1", "branch-1"),
    ).toBe(false);
  });

  it("detects an existing task assignment", () => {
    expect(isTaskAssignmentDuplicate(["task-1", "task-2"], "task-1")).toBe(
      true,
    );
  });

  it("allows a task not yet assigned to the deployment", () => {
    expect(isTaskAssignmentDuplicate(["task-1"], "task-2")).toBe(false);
  });
});
