
export type TransferResult =
  | {
      outcome: "SUCCESS";
      providerReference: string;
    }
  | {
      outcome: "FAILED";
      reason: string;
    }
  | {
      outcome: "UNKNOWN";
      reason: string;
    };

export interface AllowanceTransferProvider {
  transfer(input: {
    allowanceId: string;
    amount: number;
    currency: string;
    volunteerId: string;
    idempotencyKey: string;
  }): Promise<TransferResult>;

  getTransferStatus(input: {
  allowanceId: string;
  idempotencyKey: string;
}): Promise<TransferResult>;
}
