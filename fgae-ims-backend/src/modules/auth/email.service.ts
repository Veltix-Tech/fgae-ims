
import "dotenv/config";
import * as nodemailer from "nodemailer";
import { AppError } from "../../utils/AppError.js";

type ActivationEmailInput = {
  email: string;
  token: string;
  expiresAt: Date;
  volunteerName?: string;
  volunteerNumber?: string;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character] ?? character;
  });

const getTransporter = () => {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass || !process.env.MAIL_FROM) {
    throw new AppError(
      "Email service is not configured",
      503,
    );
  }

  const port = Number(process.env.SMTP_PORT || 587);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError("Invalid SMTP port configuration", 500);
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user,
      pass,
    },
  });
};

export const sendAccountActivationEmail = async ({
  email,
  token,
  expiresAt,
  volunteerName,
  volunteerNumber,
}: ActivationEmailInput) => {
  const appBaseUrl = process.env.APP_BASE_URL;

  if (!appBaseUrl) {
    throw new AppError(
      "Application URL is not configured",
      503,
    );
  }

  const activationUrl =
    `${appBaseUrl.replace(/\/+$/, "")}` +
    `/activate-account?token=${encodeURIComponent(token)}`;
  const safeActivationUrl = escapeHtml(activationUrl);
  const safeVolunteerName =
    volunteerName === undefined
      ? undefined
      : escapeHtml(volunteerName);
  const safeVolunteerNumber =
    volunteerNumber === undefined
      ? undefined
      : escapeHtml(volunteerNumber);

  const transporter = getTransporter();

  const isVolunteerInvitation =
    volunteerName !== undefined && volunteerNumber !== undefined;

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: isVolunteerInvitation
      ? "Activate Your FGAE Volunteer Account"
      : "Activate your FGAE-IMS account",
    text: isVolunteerInvitation
      ? [
          `Dear ${volunteerName},`,
          "",
          "Congratulations! Your FGAE volunteer registration has been completed successfully.",
          "",
          `Your official volunteer number is: ${volunteerNumber}`,
          "",
          "Your FGAE-IMS account has been created. To activate your account and set your password, please use the secure activation link below:",
          activationUrl,
          "",
          "This link expires after the configured expiration period and can only be used once.",
          "If you did not expect this invitation, please contact FGAE.",
          "",
          "Best regards,",
          "Family Guidance Association of Ethiopia (FGAE)",
        ].join("\n")
      : [
          "Welcome to FGAE-IMS.",
          "",
          "Your staff account has been created.",
          "Use the link below to set your password and activate your account:",
          activationUrl,
          "",
          `This invitation expires at ${expiresAt.toISOString()}.`,
          "If you did not expect this invitation, you can ignore this email.",
        ].join("\n"),
    html: `
      ${isVolunteerInvitation
        ? `<p>Dear ${safeVolunteerName},</p>
          <p>Congratulations! Your FGAE volunteer registration has been completed successfully.</p>
          <p><strong>Your official volunteer number is: ${safeVolunteerNumber}</strong></p>
          <p>Your FGAE-IMS account has been created. To activate your account and set your password, please use the secure link below:</p>
          <p><a href="${safeActivationUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;">Activate My Account</a></p>
          <p>This link expires after the configured expiration period and can only be used once.</p>
          <p>If you did not expect this invitation, please contact FGAE.</p>
          <p>Best regards,<br/>Family Guidance Association of Ethiopia (FGAE)</p>`
        : `<h2>Welcome to FGAE-IMS</h2>
          <p>Your staff account has been created.</p>
          <p>Use the button below to set your password and activate your account.</p>
          <p><a href="${safeActivationUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;">Activate Account</a></p>
          <p>This invitation expires at ${expiresAt.toISOString()}.</p>
          <p>If you did not expect this invitation, you can ignore this email.</p>`}
    `,
  });

  return { sent: true };
};


type PasswordResetEmailInput = {
  email: string;
  token: string;
  expiresAt: Date;
};

export const sendPasswordResetEmail = async ({
  email,
  token,
  expiresAt,
}: PasswordResetEmailInput) => {
  const appBaseUrl = process.env.APP_BASE_URL;

  if (!appBaseUrl) {
    throw new AppError(
      "Application URL is not configured",
      503,
    );
  }

  const resetUrl =
    `${appBaseUrl.replace(/\/+$/, "")}` +
    `/reset-password?token=${encodeURIComponent(token)}`;

  const transporter = getTransporter();

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: "Reset your FGAE-IMS password",
    text: [
      "You requested to reset your FGAE-IMS password.",
      "",
      "Use the link below to choose a new password:",
      resetUrl,
      "",
      `This link expires at ${expiresAt.toISOString()}.`,
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
    html: `
      <h2>Password Reset</h2>
      <p>You requested to reset your FGAE-IMS password.</p>
      <p>
        <a href="${resetUrl}"
           style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;">
          Reset Password
        </a>
      </p>
      <p>This link expires at ${expiresAt.toISOString()}.</p>
      <p>If you did not request this, you can ignore this email.</p>
    `,
  });

  return { sent: true };
};
