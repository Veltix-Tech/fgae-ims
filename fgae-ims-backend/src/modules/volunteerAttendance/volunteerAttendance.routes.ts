import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { attendanceWritePermissionChecker } from "./volunteerAttendance.permissions.js";
import {
  listVolunteerAttendanceQuerySchema,
  markVolunteerAttendanceSchema,
  projectAttendanceQuerySchema,
  updateVolunteerAttendanceSchema,
  volunteerAttendanceQuerySchema,
} from "./volunteerAttendance.schema.js";
import {
  getAttendanceById,
  getPendingAttendance,
  getVerifiedAttendance,
  listAttendance,
  listProjectAttendance,
  listVolunteerAttendance,
  markDailyAttendance,
  patchAttendance,
  rejectAttendance,
  verifyAttendance,
  getMyTodayAttendance,
  getMyAttendanceHistory,
  getVolunteerAttendanceSummary,
  getProjectAttendanceReport,
} from "./volunteerAttendance.controller.js";

const requireReadAccess = [
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_READ, permissionChecker),
];
const requireWriteAccess = [
  authenticate,
  authorize(PERMISSIONS.TASK_ASSIGN, attendanceWritePermissionChecker),
];
const requireReviewAccess = [
  authenticate,
  authorize(PERMISSIONS.ATTENDANCE_REVIEW, permissionChecker),
];

const router = Router();

router.post(
  "/volunteer-attendance/mark",
  authenticate,
  validate(markVolunteerAttendanceSchema),
  markDailyAttendance,
);
router.get(
  "/volunteer-attendance/my/today",
  authenticate,
  getMyTodayAttendance,
);
router.get(
  "/volunteer-attendance/my/history",
  authenticate,
  getMyAttendanceHistory,
);
router.get(
  "/volunteer-attendance/pending-verification",
  ...requireReadAccess,
  getPendingAttendance,
);
router.get(
  "/volunteer-attendance/verified",
  ...requireReadAccess,
  getVerifiedAttendance,
);
router.get(
  "/volunteer-attendance/reports/volunteers/:volunteerId/summary",
  ...requireReadAccess,
  getVolunteerAttendanceSummary,
);
router.get(
  "/volunteer-attendance/reports/projects/:projectId",
  ...requireReadAccess,
  getProjectAttendanceReport,
);
router.get("/volunteer-attendance", ...requireReadAccess, listAttendance);
router.get(
  "/volunteer-attendance/:id/:activityDate",
  ...requireReadAccess,
  getAttendanceById,
);
router.patch(
  "/volunteer-attendance/:id/:activityDate/verify",
  ...requireReviewAccess,
  verifyAttendance,
);

router.patch(
  "/volunteer-attendance/:id/:activityDate/reject",
  ...requireReviewAccess,
  rejectAttendance,
);
router.patch(
  "/volunteer-attendance/:id/:activityDate",
  ...requireWriteAccess,
  validate(updateVolunteerAttendanceSchema),
  patchAttendance,
);
router.get(
  "/volunteers/:volunteerId/attendance",
  ...requireReadAccess,
  listVolunteerAttendance,
);
router.get(
  "/projects/:projectId/attendance",
  ...requireReadAccess,
  listProjectAttendance,
);

export default router;
