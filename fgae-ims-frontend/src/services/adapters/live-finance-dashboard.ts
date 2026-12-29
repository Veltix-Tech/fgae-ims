import { authService, client } from "./live-auth";
import { AreaError } from "../contracts/areas";
import {
  canReadFinanceDashboard,
  canReviewFinanceQueue,
  mapAllowanceDashboardDto,
  mapAllowanceStatusForDashboard,
  mapFinanceQueueDto,
  mapPaymentDashboardDto,
  validateFinanceRejectReason,
  type FinanceDashboardService,
} from "../contracts/finance-dashboard";

function unwrap(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  return "data" in o ? o.data : raw;
}

async function guardRead(signal?: AbortSignal) {
  const identity = await authService.restore(signal);
  if (!identity) throw new AreaError("SESSION_EXPIRED");
  if (!canReadFinanceDashboard(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

async function guardReview(signal?: AbortSignal) {
  const identity = await guardRead(signal);
  if (!canReviewFinanceQueue(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

export const financeDashboardService: FinanceDashboardService = {
  async load(signal) {
    const identity = await guardRead(signal);
    const canReview = canReviewFinanceQueue(identity);
    const [allowancesRaw, paymentsRaw, queueRaw] = await Promise.all([
      client.organization(
        "/api/finance/allowances/dashboard",
        "GET",
        undefined,
        signal,
      ),
      client.organization(
        "/api/finance/payments/dashboard",
        "GET",
        undefined,
        signal,
      ),
      canReview
        ? client.organization(
            "/api/finance/allowances/finance-queue",
            "GET",
            undefined,
            signal,
          )
        : Promise.resolve([]),
    ]);

    return {
      identity,
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      timezone: "Africa/Addis_Ababa",
      canReviewQueue: canReview,
      allowanceDashboard: mapAllowanceDashboardDto(unwrap(allowancesRaw)),
      paymentDashboard: mapPaymentDashboardDto(unwrap(paymentsRaw)),
      queue: canReview ? mapFinanceQueueDto(unwrap(queueRaw), canReview) : [],
    };
  },

  async approve(input, signal) {
    await guardReview(signal);
    if (!input.id) throw new AreaError("VALIDATION");

    const raw = unwrap(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(input.id)}/finance-approve`,
        "POST",
        undefined,
        signal,
      ),
    );
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<
      string,
      unknown
    >;
    return {
      id: typeof o.id === "string" ? o.id : input.id,
      status: mapAllowanceStatusForDashboard(
        typeof o.status === "string" ? o.status : "FINANCE_APPROVED",
      ),
      ...(typeof o.version === "number" && Number.isFinite(o.version)
        ? { version: o.version }
        : {}),
      replayed: o.replayed === true,
    };
  },

  async reject(input, signal) {
    await guardReview(signal);
    if (!input.id || validateFinanceRejectReason(input.reason)) {
      throw new AreaError("VALIDATION");
    }
    const reason = input.reason.trim();
    const raw = unwrap(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(input.id)}/finance-reject`,
        "POST",
        { reason },
        signal,
      ),
    );
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<
      string,
      unknown
    >;
    return {
      id: typeof o.id === "string" ? o.id : input.id,
      status: mapAllowanceStatusForDashboard(
        typeof o.status === "string" ? o.status : "FINANCE_REJECTED",
      ),
      ...(typeof o.version === "number" && Number.isFinite(o.version)
        ? { version: o.version }
        : {}),
      replayed: o.replayed === true,
    };
  },
};
