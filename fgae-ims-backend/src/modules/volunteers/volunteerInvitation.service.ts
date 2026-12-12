import {
  createVolunteerAccountWithInvitation,
  markAccountInvitationNotification,
} from "../auth/activation.service.js";
import { sendAccountActivationEmail } from "../auth/email.service.js";

export const sendVolunteerAccountInvitation = async (
  volunteerId: string,
  actorId: string | null,
) => {
  const invitation = await createVolunteerAccountWithInvitation(
    volunteerId,
    actorId ?? undefined,
  );
  const auditMetadata = {
    userId: invitation.userId,
    personId: invitation.personId,
    volunteerId: invitation.volunteerId,
    volunteerNumber: invitation.volunteerNumber,
  };

  try {
    await sendAccountActivationEmail({
      email: invitation.email,
      token: invitation.token,
      expiresAt: invitation.expiresAt,
      volunteerName: invitation.volunteerName,
      volunteerNumber: invitation.volunteerNumber,
    });
  } catch {
    await markAccountInvitationNotification(
      invitation.notificationId,
      "FAILED",
      actorId,
      auditMetadata,
    );

    return {
      invitationSent: false,
    };
  }

  const notificationUpdated = await markAccountInvitationNotification(
    invitation.notificationId,
    "SENT",
    actorId,
    auditMetadata,
  );

  if (!notificationUpdated) {
    return { invitationSent: false };
  }

  return {
    invitationSent: true,
    volunteerNumber: invitation.volunteerNumber,
  };
};
