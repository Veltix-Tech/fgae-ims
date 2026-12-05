
import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request } from "express";
import request from "supertest";

import { PERMISSIONS } from "../../src/modules/auth/permissions.js";

const mocks = vi.hoisted(() => ({
  permissionChecker: vi.fn(),
  submitAllowance: vi.fn(),
  getFinanceQueue: vi.fn(),
  getAllowanceDashboard: vi.fn(),
  forwardAllowanceToFinance: vi.fn(),
  rejectBySupervisor: vi.fn(),
  rejectByFinance: vi.fn(),
  initiateAllowanceTransfer: vi.fn(),
  reconcileAllowanceTransfer: vi.fn(),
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

import { createFinanceRouter } from "../../src/modules/finance/finance.routes.js";
import errorHandler from "../../src/middleware/errorHandler.js";

const service = {
  submitAllowance: mocks.submitAllowance,
  getFinanceQueue: mocks.getFinanceQueue,
  getAllowanceDashboard: mocks.getAllowanceDashboard,
  forwardAllowanceToFinance: mocks.forwardAllowanceToFinance,
  rejectBySupervisor: mocks.rejectBySupervisor,
  rejectByFinance: mocks.rejectByFinance,
  initiateAllowanceTransfer: mocks.initiateAllowanceTransfer,
  reconcileAllowanceTransfer: mocks.reconcileAllowanceTransfer,
} as never;

const app = express();
app.use(express.json());
app.use("/finance", createFinanceRouter(service));
app.use(errorHandler);

describe("Finance HTTP routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.permissionChecker.mockResolvedValue(true);

    mocks.submitAllowance.mockResolvedValue({ id: "allowance-1" });
    mocks.getFinanceQueue.mockResolvedValue([]);
    mocks.getAllowanceDashboard.mockResolvedValue({
      totalRequests: 0,
      currencies: [],
    });
    mocks.forwardAllowanceToFinance.mockResolvedValue({});
    mocks.rejectBySupervisor.mockResolvedValue({});
    mocks.rejectByFinance.mockResolvedValue({});
    mocks.initiateAllowanceTransfer.mockResolvedValue({});

    mocks.reconcileAllowanceTransfer.mockResolvedValue({
  id: "allowance-1",
  status: "PAID",
  providerReference: "provider-ref-123",
});
  });

  it("allows an authorized volunteer to submit an allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances")
      .set("x-test-user", "volunteer-1")
      .send({
        amount: 500,
        currency: "ETB",
        reason: "Transport allowance",
      });

    expect(response.status).toBe(201);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "volunteer-1",
      PERMISSIONS.VOLUNTEER_ALLOWANCE_REQUEST,
    );
    expect(mocks.submitAllowance).toHaveBeenCalledWith(
      "volunteer-1",
      expect.objectContaining({ amount: 500 }),
    );
  });

  it("allows Finance to view the allowance queue", async () => {
    const response = await request(app)
      .get("/finance/allowances/finance-queue")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_ALLOWANCE_REVIEW,
    );
    expect(mocks.getFinanceQueue).toHaveBeenCalledWith("finance-user");
  });

  it("allows Finance to view the dashboard", async () => {
    const response = await request(app)
      .get("/finance/allowances/dashboard")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_REPORT_VIEW,
    );
    expect(mocks.getAllowanceDashboard).toHaveBeenCalledWith("finance-user");
  });

  it("allows a Field Supervisor to forward an allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/forward")
      .set("x-test-user", "supervisor-1");

    expect(response.status).toBe(200);
    expect(mocks.forwardAllowanceToFinance).toHaveBeenCalledWith(
      "supervisor-1",
      "allowance-1",
    );
  });

  it("allows a Field Supervisor to reject an allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/supervisor-reject")
      .set("x-test-user", "supervisor-1")
      .send({ reason: "Insufficient supporting information" });

    expect(response.status).toBe(200);
    expect(mocks.rejectBySupervisor).toHaveBeenCalledWith(
      "supervisor-1",
      "allowance-1",
      "Insufficient supporting information",
    );
  });

  it("allows Finance to reject a forwarded allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/finance-reject")
      .set("x-test-user", "finance-user")
      .send({ reason: "Request does not meet policy requirements" });

    expect(response.status).toBe(200);
    expect(mocks.rejectByFinance).toHaveBeenCalledWith(
      "finance-user",
      "allowance-1",
      "Request does not meet policy requirements",
    );
  });

  it("allows Finance to initiate an allowance transfer", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/disburse")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.initiateAllowanceTransfer).toHaveBeenCalledWith(
      "finance-user",
      "allowance-1",
    );
  });

  it("rejects requests without authentication", async () => {
    const response = await request(app).get(
      "/finance/allowances/finance-queue",
    );

    expect(response.status).toBe(401);
    expect(mocks.permissionChecker).not.toHaveBeenCalled();
  });

  it("rejects authenticated users without permission", async () => {
    mocks.permissionChecker.mockResolvedValue(false);

    const response = await request(app)
      .get("/finance/allowances/dashboard")
      .set("x-test-user", "unauthorized-user");

    expect(response.status).toBe(403);
    expect(mocks.getAllowanceDashboard).not.toHaveBeenCalled();
  });

  it("rejects invalid allowance submissions", async () => {
    const response = await request(app)
      .post("/finance/allowances")
      .set("x-test-user", "volunteer-1")
      .send({
        amount: -100,
        currency: "ETB",
        reason: "Invalid amount",
      });

    expect(response.status).toBe(400);
    expect(mocks.submitAllowance).not.toHaveBeenCalled();
  });


it("allows Finance to reconcile an unknown allowance transfer", async () => {
  const response = await request(app)
    .post("/finance/allowances/allowance-1/reconcile")
    .set("x-test-user", "finance-user");

  expect(response.status).toBe(200);
  expect(response.body.data.status).toBe("PAID");

  expect(mocks.permissionChecker).toHaveBeenCalledWith(
    "finance-user",
    PERMISSIONS.FINANCE_ALLOWANCE_DISBURSE,
  );

  expect(mocks.reconcileAllowanceTransfer).toHaveBeenCalledWith(
    "finance-user",
    "allowance-1",
  );
});

it("rejects users without Finance disbursement permission from reconciliation", async () => {
  mocks.permissionChecker.mockResolvedValue(false);

  const response = await request(app)
    .post("/finance/allowances/allowance-1/reconcile")
    .set("x-test-user", "volunteer-1");

  expect(response.status).toBe(403);
  expect(mocks.reconcileAllowanceTransfer).not.toHaveBeenCalled();
});

it("rejects unauthenticated reconciliation requests", async () => {
  const response = await request(app)
    .post("/finance/allowances/allowance-1/reconcile");

  expect(response.status).toBe(401);
  expect(mocks.reconcileAllowanceTransfer).not.toHaveBeenCalled();
});

});
