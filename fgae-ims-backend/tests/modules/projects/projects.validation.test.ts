import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  createProjectTaskSchema,
  projectDateSchema,
  projectIdParamSchema,
  reviewProjectSchema,
} from "../../../src/modules/projects/projects.schema.js";
import { canChangeTaskDepartment } from "../../../src/modules/projects/projects.workflow.js";

const validProject = {
  programId: "550e8400-e29b-41d4-a716-446655440000",
  areaId: "550e8400-e29b-41d4-a716-446655440001",
  branchId: "550e8400-e29b-41d4-a716-446655440003",
  name: "Community Health Awareness",
  description: "A community health awareness project.",
  startDate: "2026-12-15",
  endDate: "2027-03-15",
  tasks: [
    {
      departmentId: "550e8400-e29b-41d4-a716-446655440002",
      title: "Conduct community assessment",
      description: "Assess community health needs.",
      dueDate: "2027-01-15",
    },
  ],
};

describe("projectDateSchema", () => {
  it("requires a branchId", () => {
    const { branchId: _branchId, ...withoutBranch } = validProject;
    expect(createProjectSchema.safeParse(withoutBranch).success).toBe(false);
  });

  it("rejects a branchId that is not a UUID", () => {
    expect(
      createProjectSchema.safeParse({ ...validProject, branchId: "not-a-uuid" })
        .success,
    ).toBe(false);
  });

  it("accepts a project without an areaId (the area comes from the branch)", () => {
    const { areaId: _areaId, ...withoutArea } = validProject;
    expect(createProjectSchema.safeParse(withoutArea).success).toBe(true);
  });

  it("accepts a valid calendar date", () => {
    expect(projectDateSchema.safeParse("2026-12-15").success).toBe(true);
  });

  it("rejects an invalid calendar date", () => {
    expect(projectDateSchema.safeParse("2026-02-30").success).toBe(false);
  });

  it("rejects an incorrect date format", () => {
    expect(projectDateSchema.safeParse("15-12-2026").success).toBe(false);
  });
});

describe("createProjectTaskSchema", () => {
  it("accepts a valid task", () => {
    expect(
      createProjectTaskSchema.safeParse({
        departmentId: "550e8400-e29b-41d4-a716-446655440002",
        title: "Conduct community assessment",
        description: "Assess community needs.",
        dueDate: "2027-01-15",
      }).success,
    ).toBe(true);
  });

  it("rejects a task with a short title", () => {
    expect(
      createProjectTaskSchema.safeParse({
        departmentId: "550e8400-e29b-41d4-a716-446655440002",
        title: "A",
      }).success,
    ).toBe(false);
  });

  it("requires a Department for every task", () => {
    expect(
      createProjectTaskSchema.safeParse({
        title: "Conduct assessment",
      }).success,
    ).toBe(false);
  });

  it("prevents changing a task Department after volunteer assignments exist", () => {
    expect(canChangeTaskDepartment("department-1", "department-2", 1)).toBe(
      false,
    );
    expect(canChangeTaskDepartment("department-1", "department-1", 1)).toBe(
      true,
    );
    expect(canChangeTaskDepartment("department-1", "department-2", 0)).toBe(
      true,
    );
  });

  it("rejects unexpected fields", () => {
    expect(
      createProjectTaskSchema.safeParse({
        departmentId: "550e8400-e29b-41d4-a716-446655440002",
        title: "Conduct assessment",
        status: "COMPLETED",
      }).success,
    ).toBe(false);
  });
});

describe("createProjectSchema", () => {
  it("accepts a valid project with tasks", () => {
    expect(createProjectSchema.safeParse(validProject).success).toBe(true);
  });

  it("rejects a project without tasks", () => {
    expect(
      createProjectSchema.safeParse({
        ...validProject,
        tasks: [],
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid program ID", () => {
    expect(
      createProjectSchema.safeParse({
        ...validProject,
        programId: "invalid-id",
      }).success,
    ).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(
      createProjectSchema.safeParse({
        ...validProject,
        startDate: "2027-03-15",
        endDate: "2027-01-15",
      }).success,
    ).toBe(false);
  });

  it("rejects a project with an unexpected field", () => {
    expect(
      createProjectSchema.safeParse({
        ...validProject,
        status: "APPROVED",
      }).success,
    ).toBe(false);
  });
});

describe("projectIdParamSchema", () => {
  it("accepts a valid project ID", () => {
    expect(
      projectIdParamSchema.safeParse({
        projectId: validProject.programId,
      }).success,
    ).toBe(true);
  });

  it("rejects an invalid project ID", () => {
    expect(
      projectIdParamSchema.safeParse({
        projectId: "invalid",
      }).success,
    ).toBe(false);
  });
});

describe("reviewProjectSchema", () => {
  it("accepts project approval", () => {
    expect(
      reviewProjectSchema.safeParse({
        decision: "APPROVE",
      }).success,
    ).toBe(true);
  });

  it("accepts project rejection with a reason", () => {
    expect(
      reviewProjectSchema.safeParse({
        decision: "REJECT",
        rejectionReason: "The project proposal needs revision.",
      }).success,
    ).toBe(true);
  });

  it("rejects project rejection without a reason", () => {
    expect(
      reviewProjectSchema.safeParse({
        decision: "REJECT",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid decision", () => {
    expect(
      reviewProjectSchema.safeParse({
        decision: "PENDING",
      }).success,
    ).toBe(false);
  });
});
