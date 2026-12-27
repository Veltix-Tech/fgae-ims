import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request } from "express";
import request from "supertest";

import { PERMISSIONS } from "../../../src/modules/auth/permissions.js";

const mocks = vi.hoisted(() => ({
  permissionChecker: vi.fn(),
  create: vi.fn(),
  list: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  submit: vi.fn(),
  review: vi.fn(),
}));

vi.mock("../../../src/middleware/authenticate.js", () => ({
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
      auth: { userId, sessionId: "test-session" },
    });

    next();
  },
}));

vi.mock("../../../src/modules/auth/accessService.js", () => ({
  permissionChecker: mocks.permissionChecker,
}));

import { createProjectRoutes } from "../../../src/modules/projects/projects.routes.js";
import errorHandler from "../../../src/middleware/errorHandler.js";

const service = {
  create: mocks.create,
  list: mocks.list,
  getById: mocks.getById,
  update: mocks.update,
  submit: mocks.submit,
  review: mocks.review,
} as never;

const app = express();
app.use(express.json());
app.use("/projects", createProjectRoutes(service));
app.use(errorHandler);

const projectId = "11111111-1111-4111-8111-111111111111";

describe("Project HTTP routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.permissionChecker.mockResolvedValue(true);
    mocks.create.mockResolvedValue({ id: projectId });
    mocks.list.mockResolvedValue({ items: [], pagination: {} });
    mocks.getById.mockResolvedValue({ id: projectId });
    mocks.update.mockResolvedValue({ id: projectId });
    mocks.submit.mockResolvedValue({ id: projectId, status: "SUBMITTED" });
    mocks.review.mockResolvedValue({ id: projectId, status: "APPROVED" });
  });

    it("always approves on the approve route, even if the body asks for a rejection", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/approve`)
      .set("x-test-user", "area-manager-1")
      .send({ decision: "REJECT" });

    expect(response.status).toBe(200);
    expect(mocks.review).toHaveBeenCalledWith(
      "area-manager-1",
      projectId,
      expect.objectContaining({ decision: "APPROVE" }),
      expect.objectContaining({ actorId: "area-manager-1" }),
    );
  });

  it("always rejects through the reject route", async () => {
    mocks.review.mockResolvedValue({ id: projectId, status: "REJECTED" });

    const response = await request(app)
      .post(`/projects/${projectId}/reject`)
      .set("x-test-user", "area-manager-1")
      .send({ rejectionReason: "Insufficient project details" });

    expect(response.status).toBe(200);
    expect(mocks.review).toHaveBeenCalledWith(
      "area-manager-1",
      projectId,
      { decision: "REJECT", rejectionReason: "Insufficient project details" },
      expect.objectContaining({ actorId: "area-manager-1" }),
    );
  });

  it("requires a rejection reason on the reject route", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/reject`)
      .set("x-test-user", "area-manager-1")
      .send({});

    expect(response.status).toBe(400);
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("rejects requests without authentication", async () => {
    const response = await request(app).get("/projects");

    expect(response.status).toBe(401);
    expect(mocks.permissionChecker).not.toHaveBeenCalled();
  });

  it("allows an authorized user to list projects", async () => {
    const response = await request(app)
      .get("/projects")
      .set("x-test-user", "manager-1");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "manager-1",
      PERMISSIONS.PROJECT_READ,
    );
    expect(mocks.list).toHaveBeenCalled();
  });

    it("allows a Project Manager to create a project", async () => {
    const response = await request(app)
      .post("/projects")
      .set("x-test-user", "manager-1")
      .send({
        programId: "22222222-2222-4222-8222-222222222222",
        branchId: "44444444-4444-4444-8444-444444444444",
        name: "Community Health Project",
        startDate: "2026-12-20",
        tasks: [
          {
            departmentId: "55555555-5555-4555-8555-555555555555",
            title: "Visit health facilities",
          },
        ],
      });

    expect(response.status).toBe(201);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "manager-1",
      PERMISSIONS.PROJECT_CREATE,
    );
    expect(mocks.create).toHaveBeenCalledWith(
      "manager-1",
      expect.objectContaining({
        name: "Community Health Project",
        branchId: "44444444-4444-4444-8444-444444444444",
      }),
      expect.objectContaining({
        actorId: "manager-1",
        request: expect.any(Object),
      }),
    );
  });

  it("allows a Project Manager to update a project", async () => {
    const response = await request(app)
      .patch(`/projects/${projectId}`)
      .set("x-test-user", "manager-1")
      .send({ name: "Updated project name" });

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "manager-1",
      PERMISSIONS.PROJECT_UPDATE,
    );
    expect(mocks.update).toHaveBeenCalledWith(
      "manager-1",
      projectId,
      { name: "Updated project name" },
      expect.objectContaining({
        actorId: "manager-1",
        request: expect.any(Object),
      }),
    );
  });

  it("allows a Project Manager to submit a project", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/submit`)
      .set("x-test-user", "manager-1");

    console.log(response.body);

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "manager-1",
      PERMISSIONS.PROJECT_SUBMIT,
    );
    expect(mocks.submit).toHaveBeenCalledWith(
      "manager-1",
      projectId,
      expect.objectContaining({
        actorId: "manager-1",
        request: expect.any(Object),
      }),
    );
  });

  it("allows an Area Manager to approve a project", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/approve`)
      .set("x-test-user", "area-manager-1");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "area-manager-1",
      PERMISSIONS.PROJECT_APPROVE,
    );
    expect(mocks.review).toHaveBeenCalledWith(
      "area-manager-1",
      projectId,
      { decision: "APPROVE" },
      expect.objectContaining({
        actorId: "area-manager-1",
        request: expect.any(Object),
      }),
    );
    expect.any(Object);
  });

  it("allows an Area Manager to reject a project with a reason", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/reject`)
      .set("x-test-user", "area-manager-1")
      .send({ rejectionReason: "Insufficient project details" });

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "area-manager-1",
      PERMISSIONS.PROJECT_REJECT,
    );
        expect(mocks.review).toHaveBeenCalledWith(
      "area-manager-1",
      projectId,
      expect.objectContaining({
        decision: "REJECT",
        rejectionReason: "Insufficient project details",
      }),
      expect.objectContaining({
        actorId: "area-manager-1",
        request: expect.any(Object),
      }),
    );
  });

  it("rejects authenticated users without project permission", async () => {
    mocks.permissionChecker.mockResolvedValue(false);

    const response = await request(app)
      .get("/projects")
      .set("x-test-user", "unauthorized-user");

    expect(response.status).toBe(403);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("rejects invalid project creation data", async () => {
    const response = await request(app)
      .post("/projects")
      .set("x-test-user", "manager-1")
      .send({
        name: "X",
        startDate: "not-a-date",
        tasks: [],
      });

    expect(response.status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects project rejection without a reason", async () => {
    const response = await request(app)
      .post(`/projects/${projectId}/reject`)
      .set("x-test-user", "area-manager-1")
      .send({});

    expect(response.status).toBe(400);
    expect(mocks.review).not.toHaveBeenCalled();
  });
});
