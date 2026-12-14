import { describe, expect, it } from "vitest";
import { canAccessVolunteerDeployment } from "../../../src/modules/taskAssignments/taskAssignments.access.js";
import type { UserAccessContext } from "../../../src/modules/auth/accessPolicy.js";

const areaSupervisor: UserAccessContext = {
  role: "FIELD_SUPERVISOR",
  rolePermissions: [],
  areaIds: ["area-1"],
  branchIds: [],
};

const branchSupervisor: UserAccessContext = {
  role: "FIELD_SUPERVISOR",
  rolePermissions: [],
  areaIds: [],
  branchIds: ["branch-1"],
};

const superAdmin: UserAccessContext = {
  role: "SUPER_ADMIN",
  rolePermissions: [],
  areaIds: [],
  branchIds: [],
};

describe("Task assignment deployment scope", () => {
  it("allows a supervisor to access a deployment in their area", () => {
    expect(
      canAccessVolunteerDeployment(areaSupervisor, "branch-2", "area-1"),
    ).toBe(true);
  });

  it("denies a supervisor access to another area", () => {
    expect(
      canAccessVolunteerDeployment(areaSupervisor, "branch-2", "area-2"),
    ).toBe(false);
  });

  it("allows a branch supervisor to access their branch", () => {
    expect(
      canAccessVolunteerDeployment(branchSupervisor, "branch-1", "area-2"),
    ).toBe(true);
  });

  it("denies a branch supervisor access to another branch", () => {
    expect(
      canAccessVolunteerDeployment(branchSupervisor, "branch-2", "area-2"),
    ).toBe(false);
  });

  it("allows Super Admin global access", () => {
    expect(
      canAccessVolunteerDeployment(superAdmin, "branch-99", "area-99"),
    ).toBe(true);
  });
});
