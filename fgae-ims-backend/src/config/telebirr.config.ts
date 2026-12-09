const DEFAULT_PAYMENT_TIMEOUT_MINUTES = 15;
const MAX_PAYMENT_TIMEOUT_MINUTES = 120;

export const isTelebirrEnabled = (
  env: Record<string, string | undefined> = process.env,
): boolean => env.TELEBIRR_ENABLED?.trim().toLowerCase() === "true";

export const getTelebirrPaymentTimeoutMinutes = (
  env: Record<string, string | undefined> = process.env,
): number => {
  const rawValue = env.TELEBIRR_PAYMENT_TIMEOUT_MINUTES?.trim();
  if (!rawValue) {
    return DEFAULT_PAYMENT_TIMEOUT_MINUTES;
  }

  const timeout = Number(rawValue);
  if (
    !Number.isInteger(timeout) ||
    timeout < 1 ||
    timeout > MAX_PAYMENT_TIMEOUT_MINUTES
  ) {
    throw new Error(
      `TELEBIRR_PAYMENT_TIMEOUT_MINUTES must be an integer between 1 and ${MAX_PAYMENT_TIMEOUT_MINUTES}`,
    );
  }
  return timeout;
};

export const getTelebirrConfig = (
  env: Record<string, string | undefined> = process.env,
) => ({
  enabled: isTelebirrEnabled(env),
  paymentTimeoutMinutes: getTelebirrPaymentTimeoutMinutes(env),
});
