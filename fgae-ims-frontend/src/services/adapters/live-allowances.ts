import { authService, client } from "./live-auth";
import { AreaError } from "../contracts/areas";
import {
  canReviewFinanceAllowance,
  canReviewSupervisorAllowance,
  mapFinanceAllowance,
  mapFinanceAllowanceQueue,
  validateFinanceAllowanceCreate,
  type FinanceAllowanceService,
} from "../contracts/finance-allowances-live";
import { type AllowanceService } from "../contracts/allowances";

async function guardFinanceReview(signal?: AbortSignal) {
  const identity = await authService.restore(signal);
  if (!identity) throw new AreaError("SESSION_EXPIRED");
  if (!canReviewFinanceAllowance(identity)) throw new AreaError("FORBIDDEN");
  return identity;
}

function unsupported(): never {
  throw new AreaError("UNAVAILABLE");
}

export const financeAllowanceService: FinanceAllowanceService = {
  async queue(signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new AreaError("SESSION_EXPIRED");
    const finance = canReviewFinanceAllowance(identity);
    const supervisor = canReviewSupervisorAllowance(identity) && !finance;
    if (!supervisor && !finance) throw new AreaError("FORBIDDEN");
    const stage = supervisor ? "supervisor" : "finance";
    return mapFinanceAllowanceQueue(
      await client.organization(
        stage === "supervisor"
          ? "/api/finance/allowances/supervisor-queue"
          : "/api/finance/allowances/finance-queue",
        "GET",
        undefined,
        signal,
      ),
      identity,
      stage,
    );
  },
  async submit(input, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new AreaError("SESSION_EXPIRED");
    const payload = validateFinanceAllowanceCreate(input);
    return mapFinanceAllowance(
      await client.organization(
        "/api/finance/allowances",
        "POST",
        payload,
        signal,
      ),
    );
  },
  async forward(id, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new AreaError("SESSION_EXPIRED");
    if (!canReviewSupervisorAllowance(identity))
      throw new AreaError("FORBIDDEN");
    return mapFinanceAllowance(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(id)}/forward`,
        "POST",
        undefined,
        signal,
      ),
    );
  },
  async supervisorReject(id, reason, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new AreaError("SESSION_EXPIRED");
    if (!canReviewSupervisorAllowance(identity))
      throw new AreaError("FORBIDDEN");
    return mapFinanceAllowance(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(id)}/supervisor-reject`,
        "POST",
        { reason },
        signal,
      ),
    );
  },
  async financeApprove(id, signal) {
    await guardFinanceReview(signal);
    return mapFinanceAllowance(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(id)}/finance-approve`,
        "POST",
        undefined,
        signal,
      ),
    );
  },
  async financeReject(id, reason, signal) {
    await guardFinanceReview(signal);
    return mapFinanceAllowance(
      await client.organization(
        `/api/finance/allowances/${encodeURIComponent(id)}/finance-reject`,
        "POST",
        { reason },
        signal,
      ),
    );
  },
};

export const allowanceService: AllowanceService = {
  load: async () => unsupported(),
  options: async () => unsupported(),
  detail: async () => unsupported(),
  create: async () => unsupported(),
  update: async () => unsupported(),
  decide: async () => unsupported(),
};
