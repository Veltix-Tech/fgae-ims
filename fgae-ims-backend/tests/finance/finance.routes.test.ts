import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request } from "express";
import request from "supertest";

import { PERMISSIONS } from "../../src/modules/auth/permissions.js";
import { createPaymentService } from "../../src/modules/finance/payment.service.js";
import { createPaymentRouter } from "../../src/modules/finance/payment.routes.js";

const mocks = vi.hoisted(() => ({
  permissionChecker: vi.fn(),
  submitAllowance: vi.fn(),
  getFinanceQueue: vi.fn(),
  getSupervisorQueue: vi.fn(),
  getAllowanceDashboard: vi.fn(),
  forwardAllowanceToFinance: vi.fn(),
  rejectBySupervisor: vi.fn(),
  approveByFinance: vi.fn(),
  rejectByFinance: vi.fn(),
  listPayments: vi.fn(),
  getPayment: vi.fn(),
  getPaymentDashboard: vi.fn(),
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
  getSupervisorQueue: mocks.getSupervisorQueue,
  getAllowanceDashboard: mocks.getAllowanceDashboard,
  forwardAllowanceToFinance: mocks.forwardAllowanceToFinance,
  rejectBySupervisor: mocks.rejectBySupervisor,
  approveByFinance: mocks.approveByFinance,
  rejectByFinance: mocks.rejectByFinance,
} as never;

const paymentService = {
  listPayments: mocks.listPayments,
  getPayment: mocks.getPayment,
  getPaymentDashboard: mocks.getPaymentDashboard,
} as unknown as ReturnType<typeof createPaymentService>;

const app = express();
app.use(express.json());
app.use("/finance", createFinanceRouter(service));
app.use("/finance/payments", createPaymentRouter(paymentService));
app.use(errorHandler);

describe("Finance HTTP routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.permissionChecker.mockResolvedValue(true);

    mocks.submitAllowance.mockResolvedValue({ id: "allowance-1" });
    mocks.getFinanceQueue.mockResolvedValue([]);
    mocks.getSupervisorQueue.mockResolvedValue([]);
    mocks.getAllowanceDashboard.mockResolvedValue({
      totalRequests: 0,
      currencies: [],
    });
    mocks.forwardAllowanceToFinance.mockResolvedValue({
      id: "allowance-1",
      status: "FORWARDED_TO_FINANCE",
    });
    mocks.rejectBySupervisor.mockResolvedValue({
      id: "allowance-1",
      status: "SUPERVISOR_REJECTED",
    });
    mocks.approveByFinance.mockResolvedValue({
      id: "allowance-1",
      status: "FINANCE_APPROVED",
    });
    mocks.rejectByFinance.mockResolvedValue({
      id: "allowance-1",
      status: "FINANCE_REJECTED",
    });
    mocks.listPayments.mockResolvedValue({
      items: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      },
    });

    mocks.getPayment.mockResolvedValue({ id: "payment-1" });

    mocks.getPaymentDashboard.mockResolvedValue({
      totalPayments: 0,
      currencies: [],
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

  it("allows a Field Supervisor to view the scoped allowance queue", async () => {
    const response = await request(app)
      .get("/finance/allowances/supervisor-queue")
      .set("x-test-user", "supervisor-1");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "supervisor-1",
      PERMISSIONS.VOLUNTEER_ALLOWANCE_APPROVE,
    );
    expect(mocks.getSupervisorQueue).toHaveBeenCalledWith("supervisor-1");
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
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "supervisor-1",
      PERMISSIONS.VOLUNTEER_ALLOWANCE_APPROVE,
    );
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
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "supervisor-1",
      PERMISSIONS.VOLUNTEER_ALLOWANCE_REJECT,
    );
    expect(mocks.rejectBySupervisor).toHaveBeenCalledWith(
      "supervisor-1",
      "allowance-1",
      "Insufficient supporting information",
    );
  });

  it("allows Finance to approve a forwarded allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/finance-approve")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("FINANCE_APPROVED");
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_ALLOWANCE_REVIEW,
    );
    expect(mocks.approveByFinance).toHaveBeenCalledWith(
      "finance-user",
      "allowance-1",
    );
  });

  it("allows Finance to reject a forwarded allowance", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/finance-reject")
      .set("x-test-user", "finance-user")
      .send({ reason: "Request does not meet policy requirements" });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("FINANCE_REJECTED");
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_ALLOWANCE_REJECT,
    );
    expect(mocks.rejectByFinance).toHaveBeenCalledWith(
      "finance-user",
      "allowance-1",
      "Request does not meet policy requirements",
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

  it("does not expose the old allowance disbursement endpoint", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/disburse")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(404);
    expect(mocks.permissionChecker).not.toHaveBeenCalled();
  });

  it("does not expose the old allowance reconciliation endpoint", async () => {
    const response = await request(app)
      .post("/finance/allowances/allowance-1/reconcile")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(404);
    expect(mocks.permissionChecker).not.toHaveBeenCalled();
  });

  it("allows Finance to list registration payments", async () => {
    const response = await request(app)
      .get("/finance/payments?page=1&limit=20")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_TRANSACTION_VIEW,
    );
    expect(mocks.listPayments).toHaveBeenCalledWith(
      "finance-user",
      expect.objectContaining({ page: 1, limit: 20 }),
    );
  });

  it("allows Finance to view a registration payment", async () => {
    const response = await request(app)
      .get("/finance/payments/payment-1")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.getPayment).toHaveBeenCalledWith("finance-user", "payment-1");
  });

  it("allows Finance to view registration payment reports", async () => {
    const response = await request(app)
      .get("/finance/payments/dashboard")
      .set("x-test-user", "finance-user");

    expect(response.status).toBe(200);
    expect(mocks.permissionChecker).toHaveBeenCalledWith(
      "finance-user",
      PERMISSIONS.FINANCE_REPORT_VIEW,
    );
    expect(mocks.getPaymentDashboard).toHaveBeenCalledWith("finance-user");
  });
});
