import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendVolunteerAccountInvitation } from "./volunteerInvitation.service.js";

export const resendVolunteerAccountInvitation: RequestHandler = async (
  req,
  res,
) => {
  const actorId = req.auth?.userId;
  const volunteerId = req.params.id;

  if (!actorId) {
    throw new AppError("Authentication required", 401);
  }

  if (
    typeof volunteerId !== "string" ||
    !z.string().uuid().safeParse(volunteerId).success
  ) {
    throw new AppError("Invalid volunteer ID", 400);
  }

  const result = await sendVolunteerAccountInvitation(
    volunteerId,
    actorId,
  );

  if (!result.invitationSent) {
    res.status(503).json({
      status: "error",
      message:
        "Volunteer account invitation could not be completed; please retry",
      data: { invitationSent: false },
    });
    return;
  }

  res.status(200).json({
    status: "success",
    message: "Volunteer account invitation sent successfully",
    data: {
      invitationSent: true,
      volunteerNumber: result.volunteerNumber,
    },
  });
};
