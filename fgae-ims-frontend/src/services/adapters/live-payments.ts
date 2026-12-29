import { authService, client } from "./live-auth";
import { AreaError } from "../contracts/areas";
import {
  canReadFinancePayments,
  mapRegistrationPayment,
  mapRegistrationPaymentDashboard,
  mapRegistrationPaymentList,
  type FinancePaymentService,
} from "../contracts/finance-payments-live";
import type { PaymentService } from "../contracts/payments";

async function guardFinancePayments(signal?: AbortSignal) {
  const identity = await authService.restore(signal);
  if (!identity) throw new AreaError("SESSION_EXPIRED");
  if (!canReadFinancePayments(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

function unsupported(): never {
  throw new AreaError("UNAVAILABLE");
}

export const financePaymentService: FinancePaymentService = {
  async list(query = {}, signal) {
    const identity = await guardFinancePayments(signal);
    const params = new URLSearchParams();
    if (query.page) params.set("page", String(query.page));
    if (query.limit) params.set("limit", String(query.limit));
    if (query.status) params.set("status", query.status);
    if (query.search?.trim()) params.set("search", query.search.trim());
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return mapRegistrationPaymentList(
      await client.organization(
        `/api/finance/payments${suffix}`,
        "GET",
        undefined,
        signal,
      ),
      identity,
    );
  },
  async dashboard(signal) {
    const identity = await guardFinancePayments(signal);
    return mapRegistrationPaymentDashboard(
      await client.organization(
        "/api/finance/payments/dashboard",
        "GET",
        undefined,
        signal,
      ),
      identity,
    );
  },
  async detail(id, signal) {
    const identity = await guardFinancePayments(signal);
    return {
      identity,
      item: mapRegistrationPayment(
        await client.organization(
          `/api/finance/payments/${encodeURIComponent(id)}`,
          "GET",
          undefined,
          signal,
        ),
      ),
    };
  },
};

export const paymentService: PaymentService = {
  load: async () => unsupported(),
  summary: async () => unsupported(),
  detail: async () => unsupported(),
  initiate: async () => unsupported(),
  verify: async () => unsupported(),
};
