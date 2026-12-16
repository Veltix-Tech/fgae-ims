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
import volunteerInvitationRoutes from "./modules/volunteers/volunteerInvitation.routes.js";
import volunteerApplicationRoutes from "./modules/volunteers/volunteers.routes.js";
import volunteerAssignmentRoutes from "./modules/volunteerAssignments/volunteerAssignments.routes.js";
import volunteerPaymentRoutes from "./modules/volunteerPayments/volunteerPayments.routes.js";
import errorHandler from "./middleware/errorHandler.js";

import helmet from "helmet";
import { trustProxy } from "./config/security.js";

import swaggerUi from "swagger-ui-express";
import openApiSpec from "./config/swagger.js";
import volunteerAttendanceRoutes from "./modules/volunteerAttendance/volunteerAttendance.routes.js";
import taskAssignmentRoutes from "./modules/taskAssignments/taskAssignments.routes.js";

import projectPrismaRepository from "./modules/projects/projects.prisma.repository.js";
import { createProjectService } from "./modules/projects/projects.service.js";
import { createProjectRoutes } from "./modules/projects/projects.routes.js";
import hrRoutes from "./modules/hr/hr.routes.js";

import { createFinanceRouter } from "./modules/finance/finance.routes.js";
import { createFinanceService } from "./modules/finance/finance.service.js";
import financePrismaRepository from "./modules/finance/finance.prisma.repository.js";

const app: Application = express();
type RawBodyRequest = Request & { rawBody?: Buffer };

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

// API documentation
app.get("/api-docs.json", (_req, res) => {
  res.json(openApiSpec);
});

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

// Authentication routes
app.use("/auth", authRoutes);
app.use("/hr", hrRoutes);

// Protected volunteer account invitations
app.use("/api/volunteers", volunteerInvitationRoutes);
app.use("/api/volunteers", volunteerApplicationRoutes);
app.use("/api", volunteerAssignmentRoutes);
app.use("/api", volunteerPaymentRoutes);
app.use("/api", volunteerAttendanceRoutes);

app.use("/api/task-assignments", taskAssignmentRoutes);
app.use(
  "/api/projects",
  createProjectRoutes(createProjectService(projectPrismaRepository)),
);

app.use(
  "/api/finance",
  createFinanceRouter(createFinanceService(financePrismaRepository)),
);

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
