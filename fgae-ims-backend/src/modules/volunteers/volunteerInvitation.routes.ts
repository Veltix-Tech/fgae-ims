import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { hasPermission } from "./volunteers.permissions.js";
import { resendVolunteerAccountInvitation } from "./volunteerInvitation.controller.js";

const router = Router();

router.post(
  "/:id/account-invitation/resend",
  authenticate,
  authorize(PERMISSIONS.VOLUNTEER_CREATE, hasPermission),
  resendVolunteerAccountInvitation,
);

export default router;
