import { AppError } from "../../utils/AppError.js";
import type { PaymentProvider } from "./paymentProvider.js";

const notConfigured = (): AppError =>
  new AppError(
    "Telebirr integration is not configured. Configure the official merchant contract before enabling payments.",
    503,
  );

export const telebirrProvider: PaymentProvider = {
  isConfigured: false,
  async createPaymentRequest() {
    throw notConfigured();
  },
  async queryPayment() {
    throw notConfigured();
  },
  async verifyCallback() {
    throw notConfigured();
  },
};
