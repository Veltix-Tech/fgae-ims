import express, {
  type Application,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { corsOptions } from "./config/cors.js";

import prisma from "./config/db.js";
import authRoutes from "./modules/auth/auth.routes.js";
import branchesRoutes from "./modules/branches/branches.routes.js";
import areasRoutes from "./modules/areas/areas.routes.js";

import volunteerInvitationRoutes from "./modules/volunteers/volunteerInvitation.routes.js";
import volunteerApplicationRoutes from "./modules/volunteers/volunteers.routes.js";
import volunteerProjectRequestRoutes from "./modules/volunteers/volunteerProjectRequests.routes.js";
import volunteerAllowanceRoutes from "./modules/volunteers/volunteerAllowance.routes.js";
import volunteerAssignmentRoutes from "./modules/volunteerAssignments/volunteerAssignments.routes.js";
import volunteerPaymentRoutes from "./modules/volunteerPayments/volunteerPayments.routes.js";
import volunteerAttendanceRoutes from "./modules/volunteerAttendance/volunteerAttendance.routes.js";
import taskAssignmentRoutes from "./modules/taskAssignments/taskAssignments.routes.js";

import errorHandler from "./middleware/errorHandler.js";
import helmet from "helmet";
import { trustProxy } from "./config/security.js";
import swaggerUi from "swagger-ui-express";
import openApiSpec from "./config/swagger.js";
import volunteerAttendanceRoutes from "./modules/volunteerAttendance/volunteerAttendance.routes.js";
import auditLogRoutes from "./modules/audit-log/audit-log.routes.js";
import { requestContext } from "./middleware/requestContext.js";

import hrRoutes from "./modules/hr/hr.routes.js";
import { createProjectRoutes } from "./modules/projects/projects.routes.js";
import { createProjectService } from "./modules/projects/projects.service.js";
import { prismaProjectRepository } from "./modules/projects/prismaProjects.repository.js";
import { createTaskAssignmentRoutes } from "./modules/taskAssignments/taskAssignments.routes.js";
import { createTaskAssignmentService } from "./modules/taskAssignments/taskAssignments.service.js";
import { prismaTaskAssignmentRepository } from "./modules/taskAssignments/prismaTaskAssignment.repository.js";
import taskDelegationRoutes from "./modules/taskAssignments/taskDelegation.routes.js";
import taskProgressRoutes from "./modules/taskProgress/taskProgress.routes.js";
import performanceEvaluationRoutes from "./modules/performanceEvaluations/performanceEvaluations.routes.js";
import { authorize } from "./middleware/authorize.js";
import { permissionChecker } from "./modules/auth/accessService.js";
import { PERMISSIONS } from "./modules/auth/permissions.js";

import { paymentRoutes } from "./modules/finance/payment.routes.js";
import financeRepository from "./modules/finance/finance.prisma.repository.js";
import { createFinanceService } from "./modules/finance/finance.service.js";
import { createFinanceRouter } from "./modules/finance/finance.routes.js";

const app: Application = express();
type RawBodyRequest = Request & { rawBody?: Buffer };
const projectRoutes = createProjectRoutes(
  createProjectService(prismaProjectRepository),
);
const taskAssignmentRoutes = createTaskAssignmentRoutes(
  createTaskAssignmentService(prismaTaskAssignmentRepository),
  {
    requireTaskRead: authorize(PERMISSIONS.TASK_READ, permissionChecker),
    requireTaskAssign: authorize(PERMISSIONS.TASK_ASSIGN, permissionChecker),
    requireVolunteerTaskStatusUpdate: authorize(
      PERMISSIONS.TASK_STATUS_UPDATE,
      permissionChecker,
    ),
  },
);

app.set("trust proxy", trustProxy);

app.use(helmet());

// Global middleware
app.use(cors(corsOptions));
app.use(
  express.json({
    verify: (req, _res, buffer) => {
      const request = req as Request;
      if (request.originalUrl.startsWith("/api/payments/telebirr/callback")) {
        (request as RawBodyRequest).rawBody = Buffer.from(buffer);
      }
    },
  }),
);
app.use(cookieParser());
app.use(requestContext);

// API documentation
app.get("/api-docs.json", (_req, res) => {
  res.json(openApiSpec);
});

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

// Authentication and HR routes
app.use("/auth", authRoutes);
app.use("/hr", hrRoutes);

// Organization, Branch, and Area routes
app.use("/", branchesRoutes);
app.use("/areas", areasRoutes);

// Volunteer routes
app.use("/api/volunteers", volunteerInvitationRoutes);
app.use("/api/volunteers", volunteerApplicationRoutes);
app.use("/api/volunteers", volunteerAllowanceRoutes);
app.use("/api/volunteer-project-requests", volunteerProjectRequestRoutes);
app.use("/api/v1/projects", projectRoutes);
app.use("/api/v1/task-assignments", taskAssignmentRoutes);
app.use("/api/v1/tasks", taskDelegationRoutes);
app.use("/api/v1", taskProgressRoutes);
app.use("/api/v1", performanceEvaluationRoutes);
app.use("/api", volunteerAssignmentRoutes);
app.use("/api", volunteerPaymentRoutes);
app.use("/api", volunteerAttendanceRoutes);
app.use("/api/audit-log", auditLogRoutes);
app.use("/audit-log", auditLogRoutes);

app.use("/api/task-assignments", taskAssignmentRoutes);
app.use(
  "/api/projects",
  createProjectRoutes(createProjectService(projectPrismaRepository)),
);

app.use(
  "/api/finance",
  createFinanceRouter(createFinanceService(financeRepository)),
);

app.use("/api/finance/payments", paymentRoutes);

// Health check
app.get("/health", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "success",
      message: "FGAE-IMS Backend is running and connected to database",
    });
  } catch (error) {
    next(error);
  }
});

// Error handler must come after all routes
app.use(errorHandler);

export default app;
