import { describe, it, expect, vi, beforeEach } from "vitest";
import express, { type Request } from "express";
import request from "supertest";
import { PERMISSIONS } from "../../src/modules/auth/permissions.js";

const mocks = vi.hoisted(() => ({
  permissionChecker: vi.fn(),
  getHrDashboard: vi.fn(),
  getHrStaff: vi.fn(),
  getHrStaffMember: vi.fn(),
  createStaff: vi.fn(),
  getHrVolunteers: vi.fn(),
  getHrApplications: vi.fn(),
  getHrProjects: vi.fn(),
  getHrFinanceOverview: vi.fn(),
  getHrAuditLogs: vi.fn(),
}));

vi.mock("../../src/middleware/authenticate.js", () => ({
  authenticate: (
    req: Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const userId = req.header("x-test-user");

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    Object.assign(req, {
      auth: {
        userId,
        sessionId: "test-session",
      },
    });

    next();
  },
}));

vi.mock("../../src/modules/auth/accessService.js", () => ({
  permissionChecker: mocks.permissionChecker,
}));

vi.mock("../../src/modules/hr/hr.service.js", () => ({
  getHrDashboard: mocks.getHrDashboard,
  getHrStaff: mocks.getHrStaff,
  getHrStaffMember: mocks.getHrStaffMember,
  createStaff: mocks.createStaff,
  getHrVolunteers: mocks.getHrVolunteers,
  getHrApplications: mocks.getHrApplications,
  getHrProjects: mocks.getHrProjects,
  getHrFinanceOverview: mocks.getHrFinanceOverview,
  getHrAuditLogs: mocks.getHrAuditLogs,
}));

import hrRoutes from "../../src/modules/hr/hr.routes.js";
import errorHandler from "../../src/middleware/errorHandler.js";

const app = express();
app.use(express.json());
app.use("/hr", hrRoutes);
app.use(errorHandler);

describe("HR HTTP routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.permissionChecker.mockResolvedValue(true);

    mocks.getHrDashboard.mockResolvedValue({});
    mocks.getHrStaff.mockResolvedValue({});
    mocks.getHrStaffMember.mockResolvedValue({});
    mocks.createStaff.mockResolvedValue({});
    mocks.getHrVolunteers.mockResolvedValue({});
    mocks.getHrApplications.mockResolvedValue({});
    mocks.getHrProjects.mockResolvedValue({});
    mocks.getHrFinanceOverview.mockResolvedValue({});
    mocks.getHrAuditLogs.mockResolvedValue({});
  });

  it.each([
    "/hr/dashboard",
    "/hr/staff",
    "/hr/volunteers",
    "/hr/applications",
    "/hr/projects",
    "/hr/finance",
    "/hr/audit-logs",
  ])("allows an authorized user to access GET %s", async (path) => {
    const response = await request(app).get(path).set("x-test-user", "hr-user");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("success");
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "hr-user",
      PERMISSIONS.HR_READ,
    );
  });

  it("routes staff detail through the HR controller", async () => {
    const response = await request(app)
      .get("/hr/staff/staff-1")
      .set("x-test-user", "hr-user");

    expect(response.status).toBe(200);
    expect(mocks.getHrStaffMember).toHaveBeenCalledWith("hr-user", "staff-1");
  });

  it("rejects requests without authentication", async () => {
    const response = await request(app).get("/hr/dashboard");

    expect(response.status).toBe(401);
    expect(mocks.permissionChecker).not.toHaveBeenCalled();
  });

  it("rejects authenticated users without HR_READ permission", async () => {
    mocks.permissionChecker.mockResolvedValue(false);

    const response = await request(app)
      .get("/hr/dashboard")
      .set("x-test-user", "unauthorized-user");

    expect(response.status).toBe(403);
    expect(mocks.getHrDashboard).not.toHaveBeenCalled();
  });

  it("passes audit pagination and search query parameters to the controller", async () => {
    await request(app)
      .get("/hr/audit-logs?page=2&limit=10&search=login")
      .set("x-test-user", "hr-user");

    expect(mocks.getHrAuditLogs).toHaveBeenCalledWith(
      "hr-user",
      2,
      10,
      "login",
    );
  });

  it("registers the staff creation endpoint and validates its body", async () => {
    const response = await request(app)
      .post("/hr/staff")
      .set("x-test-user", "hr-user");

    expect(response.status).toBe(400);
  });

  it("rejects Excel preview when no file is uploaded", async () => {
    const response = await request(app)
      .post("/hr/staff/import/preview")
      .set("x-test-user", "hr-user");

    expect(response.status).toBe(400);
  });

  it("rejects Excel confirmation without staff rows", async () => {
    const response = await request(app)
      .post("/hr/staff/import/confirm")
      .set("x-test-user", "hr-user")
      .send({});

    expect(response.status).toBe(400);
  });

  it("rejects unsupported HR export types", async () => {
    const response = await request(app)
      .get("/hr/export/invalid")
      .set("x-test-user", "hr-user");

    expect(response.status).toBe(400);
  });
  it("downloads the staff Excel import template", async () => {
    const response = await request(app)
      .get("/hr/staff/import/template")
      .set("x-test-user", "hr-user");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("spreadsheetml");
    expect(response.headers["content-disposition"]).toContain(
      "staff-import-template.xlsx",
    );
  });
});
