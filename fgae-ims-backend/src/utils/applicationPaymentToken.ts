import { createHash, randomBytes } from "node:crypto";

export const APPLICATION_PAYMENT_TOKEN_TTL_DAYS = 30;

export const createApplicationPaymentToken = () => {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashApplicationPaymentToken(token);
  const expiresAt = new Date(
    Date.now() +
      APPLICATION_PAYMENT_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  return { token, tokenHash, expiresAt };
};

export const hashApplicationPaymentToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");
