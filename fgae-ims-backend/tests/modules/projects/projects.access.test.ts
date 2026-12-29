import { describe, expect, it } from "vitest";
import {
  canAccessProject,
  canCreateProjectInArea,
  canAccessProjectBranch,
  canCreateProjectInBranch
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
    const projectManager: UserAccessContext = {
    role: "PROJECT_MANAGER",
    rolePermissions: [],
    areaIds: ["area-1"],
    branchIds: ["branch-1"],
  };

  it("lets a Project Manager access a project in their branch", () => {
    expect(canAccessProjectBranch(projectManager, "branch-1", "area-1")).toBe(true);
  });

  it("denies a Project Manager another branch in the same area", () => {
    expect(canAccessProjectBranch(projectManager, "branch-2", "area-1")).toBe(false);
  });

  it("denies a Project Manager creating a project in another branch", () => {
    expect(canCreateProjectInBranch(projectManager, "branch-2", "area-1")).toBe(false);
  });

  it("lets an Area Manager access any branch in their area", () => {
    expect(canAccessProjectBranch(areaManager, "branch-2", "area-1")).toBe(true);
    expect(canAccessProjectBranch(areaManager, "branch-9", "area-2")).toBe(false);
  });

  it("limits a Branch Manager to their own branch", () => {
    expect(canAccessProjectBranch(branchManager, "branch-1", "area-1")).toBe(true);
    expect(canAccessProjectBranch(branchManager, "branch-2", "area-1")).toBe(false);
  });

  it("lets Super Admin access any branch", () => {
    expect(canAccessProjectBranch(superAdmin, "branch-99", "area-99")).toBe(true);
  });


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
