import { describe, expect, it } from "vitest";
import {
  canActivateProject,
  canReviewProject,
  canSubmitProject,
  getReviewedProjectStatus,
  canDeployVolunteers,
  getProjectStatusAfterDeployment,
} from "../../../src/modules/projects/projects.workflow.js";

import {
  canEditProject,
  canManageProjectTasks,
} from "../../../src/modules/projects/projects.workflow.js";

describe("project editing permissions", () => {
  it("allows editing a draft project", () => {
    expect(canEditProject("DRAFT")).toBe(true);
  });

  it("allows editing a rejected project", () => {
    expect(canEditProject("REJECTED")).toBe(true);
  });

  it("prevents editing a submitted project", () => {
    expect(canEditProject("SUBMITTED")).toBe(false);
  });

  it("prevents editing an approved project", () => {
    expect(canEditProject("APPROVED")).toBe(false);
  });

  it("allows task definition changes only when the project is editable", () => {
    expect(canManageProjectTasks("DRAFT")).toBe(true);
    expect(canManageProjectTasks("REJECTED")).toBe(true);
    expect(canManageProjectTasks("SUBMITTED")).toBe(false);
    expect(canManageProjectTasks("APPROVED")).toBe(false);
  });
});

describe("Project workflow", () => {
  it("allows draft projects to be submitted", () => {
    expect(canSubmitProject("DRAFT")).toBe(true);
  });

  it("allows rejected projects to be resubmitted", () => {
    expect(canSubmitProject("REJECTED")).toBe(true);
  });

  it("does not allow approved projects to be resubmitted", () => {
    expect(canSubmitProject("APPROVED")).toBe(false);
  });

  it("allows only submitted projects to be reviewed", () => {
    expect(canReviewProject("SUBMITTED")).toBe(true);
    expect(canReviewProject("DRAFT")).toBe(false);
    expect(canReviewProject("APPROVED")).toBe(false);
  });

  it("changes approved decisions to APPROVED", () => {
    expect(getReviewedProjectStatus("APPROVE")).toBe("APPROVED");
  });

  it("changes rejected decisions to REJECTED", () => {
    expect(getReviewedProjectStatus("REJECT")).toBe("REJECTED");
  });

  it("allows approved projects to become active", () => {
    expect(canActivateProject("APPROVED")).toBe(true);
  });

  it("does not allow unapproved projects to become active", () => {
    expect(canActivateProject("SUBMITTED")).toBe(false);
    expect(canActivateProject("DRAFT")).toBe(false);
  });
});

describe("project deployment lifecycle", () => {
  it("allows deployment for approved projects", () => {
    expect(canDeployVolunteers("APPROVED")).toBe(true);
  });

  it("allows additional deployment for active projects", () => {
    expect(canDeployVolunteers("ACTIVE")).toBe(true);
  });

  it("does not allow deployment for draft projects", () => {
    expect(canDeployVolunteers("DRAFT")).toBe(false);
  });

  it("does not allow deployment for submitted projects", () => {
    expect(canDeployVolunteers("SUBMITTED")).toBe(false);
  });

  it("does not allow deployment for rejected projects", () => {
    expect(canDeployVolunteers("REJECTED")).toBe(false);
  });

  it("does not allow deployment for completed projects", () => {
    expect(canDeployVolunteers("COMPLETED")).toBe(false);
  });

  it("does not allow deployment for cancelled projects", () => {
    expect(canDeployVolunteers("CANCELLED")).toBe(false);
  });

  it("activates an approved project after its first deployment", () => {
    expect(getProjectStatusAfterDeployment("APPROVED")).toBe("ACTIVE");
  });

  it("keeps an active project active after additional deployments", () => {
    expect(getProjectStatusAfterDeployment("ACTIVE")).toBe("ACTIVE");
  });
});
