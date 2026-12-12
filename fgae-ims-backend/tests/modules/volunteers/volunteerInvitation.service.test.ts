import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createVolunteerAccountWithInvitation,
  markAccountInvitationNotification,
  sendAccountActivationEmail,
} = vi.hoisted(() => ({
  createVolunteerAccountWithInvitation: vi.fn(),
  markAccountInvitationNotification: vi.fn(),
  sendAccountActivationEmail: vi.fn(),
}));

vi.mock("../../../src/modules/auth/activation.service.js", () => ({
  createVolunteerAccountWithInvitation,
  markAccountInvitationNotification,
}));

vi.mock("../../../src/modules/auth/email.service.js", () => ({
  sendAccountActivationEmail,
}));

import { sendVolunteerAccountInvitation } from "../../../src/modules/volunteers/volunteerInvitation.service.js";

const invitation = {
  userId: "user-id",
  email: "volunteer@example.com",
  token: "secret-token",
  expiresAt: new Date("2026-12-01T00:00:00Z"),
  notificationId: "notification-id",
  volunteerName: "Aster Example",
  volunteerNumber: "VOL-2026-0001",
  personId: "person-id",
  volunteerId: "volunteer-id",
};

describe("sendVolunteerAccountInvitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createVolunteerAccountWithInvitation.mockResolvedValue(invitation);
    markAccountInvitationNotification.mockResolvedValue(true);
    sendAccountActivationEmail.mockResolvedValue({ sent: true });
  });

  it("sends the invitation and marks that delivery SENT", async () => {
    const result = await sendVolunteerAccountInvitation(
      "volunteer-id",
      "staff-id",
    );

    expect(createVolunteerAccountWithInvitation).toHaveBeenCalledWith(
      "volunteer-id",
      "staff-id",
    );
    expect(sendAccountActivationEmail).toHaveBeenCalledWith({
      email: invitation.email,
      token: invitation.token,
      expiresAt: invitation.expiresAt,
      volunteerName: invitation.volunteerName,
      volunteerNumber: invitation.volunteerNumber,
    });
    expect(markAccountInvitationNotification).toHaveBeenCalledWith(
      "notification-id",
      "SENT",
      "staff-id",
      {
        userId: "user-id",
        personId: "person-id",
        volunteerId: "volunteer-id",
        volunteerNumber: "VOL-2026-0001",
      },
    );
    expect(result).toEqual({
      invitationSent: true,
      volunteerNumber: "VOL-2026-0001",
    });
    expect(result).not.toHaveProperty("token");
  });

  it("marks the invitation FAILED and reports failure when email delivery fails", async () => {
    sendAccountActivationEmail.mockRejectedValueOnce(
      new Error("SMTP unavailable"),
    );

    const result = await sendVolunteerAccountInvitation(
      "volunteer-id",
      "staff-id",
    );

    expect(markAccountInvitationNotification).toHaveBeenCalledWith(
      "notification-id",
      "FAILED",
      "staff-id",
      expect.objectContaining({ userId: "user-id" }),
    );
    expect(result).toEqual({ invitationSent: false });
  });

  it("does not send email when the registered-volunteer gate rejects", async () => {
    createVolunteerAccountWithInvitation.mockRejectedValueOnce(
      new Error("Verified payment is required"),
    );

    await expect(
      sendVolunteerAccountInvitation("volunteer-id", "staff-id"),
    ).rejects.toThrow("Verified payment is required");

    expect(sendAccountActivationEmail).not.toHaveBeenCalled();
    expect(markAccountInvitationNotification).not.toHaveBeenCalled();
  });

  it("surfaces notification update failures after delivery", async () => {
    markAccountInvitationNotification.mockRejectedValueOnce(
      new Error("Notification update failed"),
    );

    await expect(
      sendVolunteerAccountInvitation("volunteer-id", "staff-id"),
    ).rejects.toThrow("Notification update failed");
  });

  it("does not report success when the invitation notification was superseded", async () => {
    markAccountInvitationNotification.mockResolvedValueOnce(false);

    await expect(
      sendVolunteerAccountInvitation("volunteer-id", "staff-id"),
    ).resolves.toEqual({ invitationSent: false });
  });
});
