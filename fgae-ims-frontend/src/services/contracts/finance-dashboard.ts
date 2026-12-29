import type { Identity } from "./auth";
import { AreaError } from "./areas";
import { isGlobalAdmin } from "./participant-overview";

export const devAllowanceStatuses = [
  "SUBMITTED",
  "SUPERVISOR_REJECTED",
  "FORWARDED_TO_FINANCE",
  "FINANCE_APPROVED",
  "FINANCE_REJECTED",
] as const;
export type DevAllowanceStatus = (typeof devAllowanceStatuses)[number];

export const devPaymentStatuses = [
  "PENDING",
  "PROCESSING",
  "VERIFIED",
  "FAILED",
  "EXPIRED",
  "UNKNOWN",
] as const;
export type DevPaymentStatus = (typeof devPaymentStatuses)[number];

// Matches origin/Dev rolePermissions.ts FINANCE_REPORT_VIEW (HR_OFFICER maps to HR in frontend).
export function canReadFinanceDashboard(identity: Identity): boolean {
  return (
    identity.accountState === "ACTIVE" &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        (g) =>
          ["FINANCE_OFFICER", "AREA_MANAGER", "BRANCH_MANAGER", "HR"].includes(
            g.role,
          ) && ["global", "area", "branch", "project"].includes(g.scope.kind),
      ))
  );
}

// Matches origin/Dev rolePermissions.ts FINANCE_ALLOWANCE_REVIEW / FINANCE_ALLOWANCE_REJECT.
export function canReviewFinanceQueue(identity: Identity): boolean {
  return (
    identity.accountState === "ACTIVE" &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        (g) =>
          g.role === "FINANCE_OFFICER" &&
          ["global", "area", "branch", "project"].includes(g.scope.kind),
      ))
  );
}

export function isRecordInFinanceScope(
  identity: Identity,
  row: { areaId: string; branchId: string; projectId: string },
): boolean {
  if (!canReadFinanceDashboard(identity)) return false;
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      (g) =>
        ["FINANCE_OFFICER", "AREA_MANAGER", "BRANCH_MANAGER", "HR"].includes(
          g.role,
        ) &&
        (g.scope.kind === "global" ||
          (g.scope.kind === "area" && g.scope.id === row.areaId) ||
          (g.scope.kind === "branch" && g.scope.id === row.branchId) ||
          (g.scope.kind === "project" && g.scope.id === row.projectId)),
    )
  );
}

export interface CurrencyAllowanceSummary {
  currency: string;
  requestCount: number;
  totalRequestedAmount: number;
  approvedAmount: number;
  statusCounts: Record<DevAllowanceStatus, number>;
}

export interface AllowanceDashboardSummary {
  totalRequests: number;
  currencies: CurrencyAllowanceSummary[];
}

export interface CurrencyPaymentSummary {
  currency: string;
  totalPayments: number;
  verifiedAmount: number;
  statusCounts: Record<DevPaymentStatus, number>;
}

export interface PaymentDashboardSummary {
  totalPayments: number;
  currencies: CurrencyPaymentSummary[];
}

export interface FinanceQueueItem {
  id: string;
  title: string;
  volunteerName: string;
  projectName: string;
  branchName: string;
  amount: number;
  currency: string;
  reason: string;
  status: DevAllowanceStatus;
  submittedAt: string;
  version?: number;
  canApprove: boolean;
  canReject: boolean;
  selfRequestBlocked: boolean;
  href: string | null;
}

export interface FinanceDashboardSnapshot {
  identity: Identity;
  ownerId: string;
  complete: true;
  generatedAt: string;
  timezone: "Africa/Addis_Ababa";
  canReviewQueue: boolean;
  allowanceDashboard: AllowanceDashboardSummary;
  paymentDashboard: PaymentDashboardSummary;
  queue: FinanceQueueItem[];
}

export interface FinanceReviewInput {
  id: string;
  version?: number;
  idempotencyKey: string;
}

export interface FinanceRejectInput extends FinanceReviewInput {
  reason: string;
}

export interface FinanceReviewResult {
  id: string;
  status: DevAllowanceStatus;
  version?: number;
  replayed?: boolean;
}

export function validateFinanceRejectReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 5 || trimmed.length > 1000) return "reasonInvalid";
  return null;
}

function emptyAllowanceCounts(): Record<DevAllowanceStatus, number> {
  return {
    SUBMITTED: 0,
    SUPERVISOR_REJECTED: 0,
    FORWARDED_TO_FINANCE: 0,
    FINANCE_APPROVED: 0,
    FINANCE_REJECTED: 0,
  };
}

function emptyPaymentCounts(): Record<DevPaymentStatus, number> {
  return {
    PENDING: 0,
    PROCESSING: 0,
    VERIFIED: 0,
    FAILED: 0,
    EXPIRED: 0,
    UNKNOWN: 0,
  };
}

export function buildAllowanceDashboard(
  items: readonly {
    currency: string;
    amount: number;
    status: DevAllowanceStatus;
  }[],
): AllowanceDashboardSummary {
  const map = new Map<string, CurrencyAllowanceSummary>();
  for (const item of items) {
    const currency = item.currency.trim().toUpperCase() || "ETB";
    let summary = map.get(currency);
    if (!summary) {
      summary = {
        currency,
        requestCount: 0,
        totalRequestedAmount: 0,
        approvedAmount: 0,
        statusCounts: emptyAllowanceCounts(),
      };
      map.set(currency, summary);
    }
    summary.requestCount++;
    summary.totalRequestedAmount =
      Math.round((summary.totalRequestedAmount + item.amount) * 100) / 100;
    summary.statusCounts[item.status]++;
    if (item.status === "FINANCE_APPROVED") {
      summary.approvedAmount =
        Math.round((summary.approvedAmount + item.amount) * 100) / 100;
    }
  }
  return {
    totalRequests: items.length,
    currencies: [...map.values()].sort((a, b) =>
      a.currency.localeCompare(b.currency),
    ),
  };
}

export function buildPaymentDashboard(
  items: readonly {
    currency: string;
    amount: number;
    status: DevPaymentStatus;
  }[],
): PaymentDashboardSummary {
  const map = new Map<string, CurrencyPaymentSummary>();
  for (const item of items) {
    const currency = item.currency.trim().toUpperCase() || "ETB";
    let summary = map.get(currency);
    if (!summary) {
      summary = {
        currency,
        totalPayments: 0,
        verifiedAmount: 0,
        statusCounts: emptyPaymentCounts(),
      };
      map.set(currency, summary);
    }
    summary.totalPayments++;
    summary.statusCounts[item.status]++;
    if (item.status === "VERIFIED") {
      summary.verifiedAmount =
        Math.round((summary.verifiedAmount + item.amount) * 100) / 100;
    }
  }
  return {
    totalPayments: items.length,
    currencies: [...map.values()].sort((a, b) =>
      a.currency.localeCompare(b.currency),
    ),
  };
}

function asObj(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AreaError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}

function asFinite(value: unknown, fallback = 0): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(num) ? num : fallback;
}

function asAllowanceStatus(value: unknown): DevAllowanceStatus {
  if (
    typeof value === "string" &&
    (devAllowanceStatuses as readonly string[]).includes(value)
  ) {
    return value as DevAllowanceStatus;
  }
  if (value === "VERIFIED") return "FORWARDED_TO_FINANCE";
  if (value === "APPROVED" || value === "PROCESSING" || value === "PAID")
    return "FINANCE_APPROVED";
  if (value === "RETURNED" || value === "CANCELLED" || value === "FAILED")
    return "FINANCE_REJECTED";
  return "SUBMITTED";
}

function asPaymentStatus(value: unknown): DevPaymentStatus {
  if (
    typeof value === "string" &&
    (devPaymentStatuses as readonly string[]).includes(value)
  ) {
    return value as DevPaymentStatus;
  }
  if (value === "SUCCESSFUL") return "VERIFIED";
  if (value === "CANCELLED") return "EXPIRED";
  return "UNKNOWN";
}

export function mapAllowanceDashboardDto(
  raw: unknown,
): AllowanceDashboardSummary {
  const o = asObj(raw);
  const rawList = Array.isArray(o.currencies) ? o.currencies : [];
  const currencies: CurrencyAllowanceSummary[] = rawList.map((entry) => {
    const c = asObj(entry);
    const sc =
      c.statusCounts && typeof c.statusCounts === "object"
        ? (c.statusCounts as Record<string, unknown>)
        : {};
    const statusCounts = emptyAllowanceCounts();
    for (const s of devAllowanceStatuses)
      statusCounts[s] = Math.max(0, Math.floor(asFinite(sc[s], 0)));
    return {
      currency:
        typeof c.currency === "string" && c.currency.trim()
          ? c.currency.toUpperCase()
          : "ETB",
      requestCount: Math.max(0, Math.floor(asFinite(c.requestCount, 0))),
      totalRequestedAmount: asFinite(c.totalRequestedAmount, 0),
      approvedAmount: asFinite(c.approvedAmount, 0),
      statusCounts,
    };
  });
  return {
    totalRequests: Math.max(
      0,
      Math.floor(
        asFinite(
          o.totalRequests,
          currencies.reduce((s, c) => s + c.requestCount, 0),
        ),
      ),
    ),
    currencies,
  };
}

export function mapPaymentDashboardDto(raw: unknown): PaymentDashboardSummary {
  const o = asObj(raw);
  const rawList = Array.isArray(o.currencies) ? o.currencies : [];
  const currencies: CurrencyPaymentSummary[] = rawList.map((entry) => {
    const c = asObj(entry);
    const sc =
      c.statusCounts && typeof c.statusCounts === "object"
        ? (c.statusCounts as Record<string, unknown>)
        : {};
    const statusCounts = emptyPaymentCounts();
    for (const s of devPaymentStatuses)
      statusCounts[s] = Math.max(0, Math.floor(asFinite(sc[s], 0)));
    return {
      currency:
        typeof c.currency === "string" && c.currency.trim()
          ? c.currency.toUpperCase()
          : "ETB",
      totalPayments: Math.max(0, Math.floor(asFinite(c.totalPayments, 0))),
      verifiedAmount: asFinite(c.verifiedAmount, 0),
      statusCounts,
    };
  });
  return {
    totalPayments: Math.max(
      0,
      Math.floor(
        asFinite(
          o.totalPayments,
          currencies.reduce((s, c) => s + c.totalPayments, 0),
        ),
      ),
    ),
    currencies,
  };
}

export function mapFinanceQueueDto(
  raw: unknown,
  canReview: boolean,
): FinanceQueueItem[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? Array.isArray((raw as Record<string, unknown>).items)
        ? ((raw as Record<string, unknown>).items as unknown[])
        : Array.isArray((raw as Record<string, unknown>).queue)
          ? ((raw as Record<string, unknown>).queue as unknown[])
          : Array.isArray((raw as Record<string, unknown>).records)
            ? ((raw as Record<string, unknown>).records as unknown[])
            : []
      : [];
  return list.map((entry) => {
    const r = asObj(entry);
    const id = typeof r.id === "string" ? r.id : "";
    if (!id) throw new AreaError("INVALID_RESPONSE");
    const status = asAllowanceStatus(r.status);
    const selfRequestBlocked = r.selfRequestBlocked === true;
    return {
      id,
      title: typeof r.title === "string" && r.title.trim() ? r.title : "—",
      volunteerName:
        typeof r.volunteerName === "string" && r.volunteerName.trim()
          ? r.volunteerName
          : typeof r.volunteerId === "string"
            ? r.volunteerId
            : "—",
      projectName:
        typeof r.projectName === "string" && r.projectName.trim()
          ? r.projectName
          : "—",
      branchName:
        typeof r.branchName === "string" && r.branchName.trim()
          ? r.branchName
          : "—",
      amount: asFinite(r.amount, 0),
      currency:
        typeof r.currency === "string" && r.currency.trim()
          ? r.currency.toUpperCase()
          : "ETB",
      reason: typeof r.reason === "string" ? r.reason : "",
      status,
      submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : "",
      ...(typeof r.version === "number" &&
      Number.isSafeInteger(r.version) &&
      r.version > 0
        ? { version: r.version }
        : {}),
      canApprove:
        canReview &&
        status === "FORWARDED_TO_FINANCE" &&
        !selfRequestBlocked &&
        r.canApprove !== false,
      canReject:
        canReview && status === "FORWARDED_TO_FINANCE" && r.canReject !== false,
      selfRequestBlocked,
      href:
        typeof r.href === "string" && r.href.startsWith("/") ? r.href : null,
    };
  });
}

export function mapPaymentStatusForDashboard(status: string): DevPaymentStatus {
  return asPaymentStatus(status);
}

export function mapAllowanceStatusForDashboard(
  status: string,
): DevAllowanceStatus {
  return asAllowanceStatus(status);
}

function csvCell(value: string | number): string {
  const s = String(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildFinanceDashboardCsv(
  snapshot: FinanceDashboardSnapshot,
  headers: {
    section: string;
    currency: string;
    statusOrMetric: string;
    count: string;
    amount: string;
  },
  meta: {
    generatedLabel: string;
    timezoneLabel: string;
    allowancesLabel: string;
    paymentsLabel: string;
    queueLabel: string;
  },
  statusLabel: (s: string) => string,
): string {
  const lines: string[] = [
    [csvCell(meta.generatedLabel), csvCell(snapshot.generatedAt)].join(","),
    [csvCell(meta.timezoneLabel), csvCell(snapshot.timezone)].join(","),
    "",
    [
      csvCell(headers.section),
      csvCell(headers.currency),
      csvCell(headers.statusOrMetric),
      csvCell(headers.count),
      csvCell(headers.amount),
    ].join(","),
  ];
  for (const c of snapshot.allowanceDashboard.currencies) {
    lines.push(
      [
        csvCell(meta.allowancesLabel),
        csvCell(c.currency),
        csvCell("TOTAL"),
        csvCell(c.requestCount),
        csvCell(c.totalRequestedAmount.toFixed(2)),
      ].join(","),
    );
    lines.push(
      [
        csvCell(meta.allowancesLabel),
        csvCell(c.currency),
        csvCell("FINANCE_APPROVED"),
        csvCell(c.statusCounts.FINANCE_APPROVED),
        csvCell(c.approvedAmount.toFixed(2)),
      ].join(","),
    );
    for (const s of devAllowanceStatuses) {
      if (s === "FINANCE_APPROVED") continue;
      lines.push(
        [
          csvCell(meta.allowancesLabel),
          csvCell(c.currency),
          csvCell(statusLabel(s)),
          csvCell(c.statusCounts[s]),
          csvCell(""),
        ].join(","),
      );
    }
  }
  for (const c of snapshot.paymentDashboard.currencies) {
    lines.push(
      [
        csvCell(meta.paymentsLabel),
        csvCell(c.currency),
        csvCell("TOTAL"),
        csvCell(c.totalPayments),
        csvCell(c.verifiedAmount.toFixed(2)),
      ].join(","),
    );
    for (const s of devPaymentStatuses) {
      lines.push(
        [
          csvCell(meta.paymentsLabel),
          csvCell(c.currency),
          csvCell(statusLabel(s)),
          csvCell(c.statusCounts[s]),
          csvCell(""),
        ].join(","),
      );
    }
  }
  for (const q of snapshot.queue) {
    lines.push(
      [
        csvCell(meta.queueLabel),
        csvCell(q.currency),
        csvCell(`${q.title} · ${q.volunteerName}`),
        csvCell(1),
        csvCell(q.amount.toFixed(2)),
      ].join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export interface FinanceDashboardService {
  load(signal?: AbortSignal): Promise<FinanceDashboardSnapshot>;
  approve(
    input: FinanceReviewInput,
    signal?: AbortSignal,
  ): Promise<FinanceReviewResult>;
  reject(
    input: FinanceRejectInput,
    signal?: AbortSignal,
  ): Promise<FinanceReviewResult>;
}
