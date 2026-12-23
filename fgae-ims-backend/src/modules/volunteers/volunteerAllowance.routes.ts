import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { permissionChecker } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import {
  getMyAllowance,
  getMyAllowanceAssignments,
  listMyAllowances,
  submitMyAllowance,
} from "./volunteerAllowance.controller.js";

const router = Router();
const volunteerAllowanceAccess = [
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_ALLOWANCE_REQUEST, permissionChecker),
];

router.get("/me/allowances/assignments", ...volunteerAllowanceAccess, getMyAllowanceAssignments);
router.post("/me/allowances", ...volunteerAllowanceAccess, submitMyAllowance);
router.get("/me/allowances", ...volunteerAllowanceAccess, listMyAllowances);
router.get("/me/allowances/:id", ...volunteerAllowanceAccess, getMyAllowance);

export default router;
