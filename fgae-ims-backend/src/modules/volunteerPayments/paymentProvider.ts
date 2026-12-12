export type CreateProviderPaymentInput = {
  paymentReference: string;
  merchantOrderId: string;
  amount: string;
  currency: string;
  applicantPhone: string;
};

export type CreateProviderPaymentResult = {
  checkoutUrl: string;
  providerOrderReference: string;
  expiresAt: Date;
};

export type QueryProviderPaymentInput = {
  paymentReference: string;
  merchantOrderId: string;
  providerOrderReference: string | null;
};

export type ProviderPaymentStatus = {
  paymentReference: string;
  merchantOrderId: string;
  providerOrderReference: string | null;
  transactionReference: string | null;
  amount: string;
  currency: string;
  status: "PENDING" | "VERIFIED" | "FAILED" | "EXPIRED";
};

export type VerifyProviderCallbackInput = {
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
};

export type VerifiedProviderCallback = ProviderPaymentStatus;

export interface PaymentProvider {
  readonly isConfigured: boolean;
  createPaymentRequest(
    input: CreateProviderPaymentInput,
  ): Promise<CreateProviderPaymentResult>;
  queryPayment(
    input: QueryProviderPaymentInput,
  ): Promise<ProviderPaymentStatus>;
  verifyCallback(
    input: VerifyProviderCallbackInput,
  ): Promise<VerifiedProviderCallback>;
}
