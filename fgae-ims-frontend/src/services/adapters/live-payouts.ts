import { AreaError } from "../contracts/areas";
import type { PayoutService } from "../contracts/payouts";

const unavailable = async (): Promise<never> => {
  throw new AreaError("UNAVAILABLE");
};

export const payoutService: PayoutService = {
  load: unavailable,
  detail: unavailable,
  disburse: unavailable,
  reconcile: unavailable,
};
