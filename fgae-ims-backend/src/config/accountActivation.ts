const DEFAULT_EXPIRY_HOURS = 24;

export const getAccountActivationExpiryHours = (
  env: NodeJS.ProcessEnv = process.env,
): number => {
  const value = env.ACCOUNT_ACTIVATION_EXPIRY_HOURS;

  if (value === undefined || value.trim() === "") {
    return DEFAULT_EXPIRY_HOURS;
  }

  const hours = Number(value);

  if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
    throw new Error(
      "ACCOUNT_ACTIVATION_EXPIRY_HOURS must be an integer between 1 and 168",
    );
  }

  return hours;
};
