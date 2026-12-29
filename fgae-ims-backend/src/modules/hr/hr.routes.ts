import { Router } from "express";
import type { RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";

import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { validate } from "../../middleware/validate.js";
import { createStaffSchema } from "../auth/auth.validation.js";

import multer from "multer";
import { previewStaffExcel, confirmStaffExcel } from "./hr.controller.js";

import {
  getDashboard,
  getStaff,
  getStaffMember,
  createStaff,
  getVolunteers,
  getApplications,
  getProjects,
  getFinanceOverview,
  getAuditLogs,
  exportRecords,
  downloadStaffImportTemplate,
} from "./hr.controller.js";

const router = Router();

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!file.originalname.toLowerCase().endsWith(".xlsx")) {
      return callback(new AppError("Only .xlsx files are allowed", 400));
    }
    callback(null, true);
  },
});

const handleExcelUpload: RequestHandler = (req, res, next) => {
  excelUpload.single("file")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(
        new AppError(
          error.code === "LIMIT_FILE_SIZE"
            ? "Excel file cannot exceed 5 MB"
            : "Invalid Excel upload",
          400,
        ),
      );
    }

    if (error) return next(error);

    next();
  });
};

router.use(authenticate);

router.use(authorize(PERMISSIONS.HR_READ, permissionChecker));

router.get("/staff/import/template", downloadStaffImportTemplate);

router.post("/staff/import/preview", handleExcelUpload, previewStaffExcel);

router.post(
  "/staff/import/confirm",
  authorize(PERMISSIONS.USER_CREATE, permissionChecker),
  confirmStaffExcel,
);

router.post(
  "/staff",
  authorize(PERMISSIONS.USER_CREATE, permissionChecker),
  validate(createStaffSchema),
  createStaff,
);

router.get("/dashboard", getDashboard);
router.get("/staff", getStaff);
router.get("/staff/:id", getStaffMember);
router.get("/export/:type", exportRecords);
router.get("/volunteers", getVolunteers);
router.get("/applications", getApplications);
router.get("/projects", getProjects);
router.get("/finance", getFinanceOverview);
router.get("/audit-logs", getAuditLogs);

export default router;
