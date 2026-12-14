import { describe, expect, it } from "vitest";
import {
  canAccessProject,
  canCreateProjectInArea,
} from "../../../src/modules/projects/projects.access.js";
import type { UserAccessContext } from "../../../src/modules/auth/accessPolicy.js";

const areaManager: UserAccessContext = {
  role: "AREA_MANAGER",
  rolePermissions: [],
  areaIds: ["area-1"],
  branchIds: [],
};

const branchManager: UserAccessContext = {
  role: "BRANCH_MANAGER",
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

describe("Project access scope", () => {
  it("allows an area manager to access projects in their area", () => {
    expect(canAccessProject(areaManager, "area-1")).toBe(true);
  });

  it("denies an area manager access to another area", () => {
    expect(canAccessProject(areaManager, "area-2")).toBe(false);
  });

  it("denies a branch manager access to a project outside their area", () => {
    expect(canAccessProject(branchManager, "area-1")).toBe(false);
  });

  it("allows Super Admin to access any project", () => {
    expect(canAccessProject(superAdmin, "area-99")).toBe(true);
  });

  it("allows project creation in an assigned area", () => {
    expect(canCreateProjectInArea(areaManager, "area-1")).toBe(true);
  });

  it("denies project creation in an unassigned area", () => {
    expect(canCreateProjectInArea(areaManager, "area-2")).toBe(false);
  });

  it("allows Super Admin to create projects in any area", () => {
    expect(canCreateProjectInArea(superAdmin, "area-99")).toBe(true);
  });
});
