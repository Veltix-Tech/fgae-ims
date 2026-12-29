import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  restore: vi.fn(),
  hrOverview: vi.fn(),
  hrStaff: vi.fn(),
  hrStaffExcelPreview: vi.fn(),
  hrStaffExcelConfirm: vi.fn(),
  hrStaffExcel: vi.fn(),
  organizationRaw: vi.fn(),
}));

vi.mock("../services/adapters/live-auth", () => ({
  authService: { restore: mocks.restore },
  client: {
    hrOverview: mocks.hrOverview,
    hrStaff: mocks.hrStaff,
    hrStaffExcelPreview: mocks.hrStaffExcelPreview,
    hrStaffExcelConfirm: mocks.hrStaffExcelConfirm,
    hrStaffExcel: mocks.hrStaffExcel,
    organizationRaw: mocks.organizationRaw,
  },
}));

import { hrOverviewService } from "../services/adapters/live-hr-overview";
import { staffService } from "../services/adapters/live-staff";
import type { Identity } from "../services/contracts/auth";

const identity: Identity = {
  id: "hr-1",
  name: "HR Officer",
  email: "hr@example.test",
  accountState: "ACTIVE",
  mustChangePassword: false,
  grants: [{ role: "HR", scope: { kind: "branch", id: "branch-1" } }],
};

describe("live HR integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.restore.mockResolvedValue(identity);
  });

  it("maps the real HR dashboard response without personnel fabrication", async () => {
    mocks.hrOverview.mockResolvedValue({
      staff: 12,
      volunteers: 34,
      applications: 5,
      projects: 3,
      allowanceRequests: 7,
    });

    const result = await hrOverviewService.load();

    expect(result.overview).toMatchObject({
      kind: "dashboard",
      staff: 12,
      volunteers: 34,
      applications: 5,
      projects: 3,
      allowanceRequests: 7,
    });
  });

  it("loads authorized organization, area, and branch options", async () => {
    mocks.organizationRaw.mockImplementation(async (path: string) => {
      if (path === "/organizations") throw new Error("forbidden");
      if (path === "/areas") {
        return [{
          id: "area-1",
          name: "Central",
          organization: { id: "org-1", name: "FGAE" },
        }];
      }
      return [{
        id: "branch-1",
        name: "Branch One",
        areaId: "area-1",
        area: { organizationId: "org-1" },
      }];
    });

    const options = await staffService.options();

    expect(options.organizations).toEqual([{ id: "org-1", name: "FGAE" }]);
    expect(options.areas).toEqual([
      { id: "area-1", name: "Central", organizationId: "org-1" },
    ]);
    expect(options.branches).toEqual([
      { id: "branch-1", name: "Branch One", organizationId: "org-1", areaId: "area-1" },
    ]);
  });

  it("uses the existing HR Excel preview, confirm, template, and export routes", async () => {
    const file = new File(["xlsx"], "staff.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    mocks.hrStaffExcelPreview.mockResolvedValue({
      totalRows: 1,
      validCount: 1,
      invalidCount: 0,
      validRows: [],
      invalidRows: [],
    });
    mocks.hrStaffExcelConfirm.mockResolvedValue({ created: [], failed: [] });
    mocks.hrStaffExcel.mockResolvedValue(new Blob(["xlsx"]));

    await staffService.importPreview(file);
    await staffService.importConfirm([]);
    await staffService.downloadImportTemplate();
    await staffService.exportRecords(["staff-1"]);

    expect(mocks.hrStaffExcelPreview).toHaveBeenCalledWith(file, undefined);
    expect(mocks.hrStaffExcelConfirm).toHaveBeenCalledWith([], undefined);
    expect(mocks.hrStaffExcel).toHaveBeenCalledWith("/hr/staff/import/template", undefined);
    expect(mocks.hrStaffExcel).toHaveBeenCalledWith("/hr/export/staff?ids=staff-1", undefined);
  });
});
