import type { Identity } from "./auth";
import { AreaError } from "./areas";
import { canReadPayments } from "./payments";

export const registrationPaymentStatuses = [
  "PENDING",
  "PROCESSING",
  "VERIFIED",
  "FAILED",
  "EXPIRED",
  "UNKNOWN",
] as const;
export type RegistrationPaymentStatus =
  (typeof registrationPaymentStatuses)[number];

export interface RegistrationPayment {
  id: string;
  applicationId: string;
  amount: number;
  currency: string;
  status: RegistrationPaymentStatus;
  transactionReference: string | null;
  paymentReference: string | null;
  applicantPhone: string | null;
  failureReason: string | null;
  createdAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
  application: {
    id: string;
    status: string;
    submittedAt: string | null;
    person: {
      firstName: string;
      lastName: string;
      email: string | null;
      phone: string | null;
    };
    preferredBranch: { id: string; name: string; areaId: string } | null;
  };
}

export interface RegistrationPaymentList {
  identity: Identity;
  items: RegistrationPayment[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface RegistrationPaymentDashboard {
  identity: Identity;
  totalPayments: number;
  currencies: {
    currency: string;
    totalPayments: number;
    verifiedAmount: number;
    statusCounts: Record<RegistrationPaymentStatus, number>;
  }[];
}

export interface FinancePaymentService {
  list(
    query?: {
      page?: number;
      limit?: number;
      status?: RegistrationPaymentStatus;
      search?: string;
      from?: string;
      to?: string;
    },
    signal?: AbortSignal,
  ): Promise<RegistrationPaymentList>;
  dashboard(signal?: AbortSignal): Promise<RegistrationPaymentDashboard>;
  detail(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; item: RegistrationPayment }>;
}

const statuses = new Set<string>(registrationPaymentStatuses);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

function fail(): never {
  throw new AreaError("INVALID_RESPONSE");
}

function unwrap(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const object = value as Record<string, unknown>;
  return "data" in object ? object.data : value;
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined
    ? null
    : text(value)
      ? value
      : fail();
}

export function mapRegistrationPayment(value: unknown): RegistrationPayment {
  const source = unwrap(value);
  if (!source || typeof source !== "object" || Array.isArray(source))
    return fail();
  const row = source as Record<string, unknown>;
  const application = row.application;
  if (
    !application ||
    typeof application !== "object" ||
    Array.isArray(application)
  )
    return fail();
  const app = application as Record<string, unknown>;
  const person = app.person;
  const branch = app.preferredBranch;
  if (
    !person ||
    typeof person !== "object" ||
    Array.isArray(person) ||
    (branch !== null && (typeof branch !== "object" || Array.isArray(branch)))
  )
    return fail();
  const personRow = person as Record<string, unknown>;
  const branchRow = branch as Record<string, unknown> | null;

  if (
    !text(row.id) ||
    !text(row.applicationId) ||
    typeof row.amount !== "number" ||
    !Number.isFinite(row.amount) ||
    row.amount <= 0 ||
    !text(row.currency) ||
    !text(row.status) ||
    !statuses.has(row.status) ||
    !text(row.createdAt) ||
    Number.isNaN(Date.parse(row.createdAt)) ||
    !text(app.id) ||
    !text(app.status) ||
    !text(personRow.firstName) ||
    !text(personRow.lastName)
  )
    return fail();

  return {
    id: row.id,
    applicationId: row.applicationId,
    amount: row.amount,
    currency: row.currency,
    status: row.status as RegistrationPaymentStatus,
    transactionReference: nullableText(row.transactionReference),
    paymentReference: nullableText(row.paymentReference),
    applicantPhone: nullableText(row.applicantPhone),
    failureReason: nullableText(row.failureReason),
    createdAt: row.createdAt,
    expiresAt: nullableText(row.expiresAt),
    verifiedAt: nullableText(row.verifiedAt),
    application: {
      id: app.id,
      status: app.status,
      submittedAt: nullableText(app.submittedAt),
      person: {
        firstName: personRow.firstName,
        lastName: personRow.lastName,
        email: nullableText(personRow.email),
        phone: nullableText(personRow.phone),
      },
      preferredBranch: branchRow
        ? {
            id: text(branchRow.id) ? branchRow.id : fail(),
            name: text(branchRow.name) ? branchRow.name : fail(),
            areaId: text(branchRow.areaId) ? branchRow.areaId : fail(),
          }
        : null,
    },
  };
}

export function canReadFinancePayments(identity: Identity): boolean {
  return canReadPayments(identity);
}

export function mapRegistrationPaymentList(
  value: unknown,
  identity: Identity,
): RegistrationPaymentList {
  const source = unwrap(value);
  if (!source || typeof source !== "object" || Array.isArray(source))
    return fail();
  const row = source as Record<string, unknown>;
  const pagination = row.pagination;
  if (
    !Array.isArray(row.items) ||
    !pagination ||
    typeof pagination !== "object" ||
    Array.isArray(pagination)
  )
    return fail();
  const page = pagination as Record<string, unknown>;
  if (
    ![page.page, page.limit, page.total, page.totalPages].every(
      (v) => typeof v === "number" && Number.isInteger(v) && v >= 0,
    )
  )
    return fail();
  const pageNumber = page.page as number;
  const limitNumber = page.limit as number;
  const totalNumber = page.total as number;
  const totalPagesNumber = page.totalPages as number;
  return {
    identity,
    items: row.items.map(mapRegistrationPayment),
    pagination: {
      page: pageNumber,
      limit: limitNumber,
      total: totalNumber,
      totalPages: totalPagesNumber,
    },
  };
}

export function mapRegistrationPaymentDashboard(
  value: unknown,
  identity: Identity,
): RegistrationPaymentDashboard {
  const source = unwrap(value);
  if (!source || typeof source !== "object" || Array.isArray(source))
    return fail();
  const row = source as Record<string, unknown>;
  if (typeof row.totalPayments !== "number" || !Array.isArray(row.currencies))
    return fail();
  const currencies = row.currencies.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      return fail();
    const item = entry as Record<string, unknown>;
    const counts = item.statusCounts;
    if (
      !text(item.currency) ||
      typeof item.totalPayments !== "number" ||
      typeof item.verifiedAmount !== "number" ||
      !counts ||
      typeof counts !== "object" ||
      Array.isArray(counts)
    )
      return fail();
    const statusCounts = {} as Record<RegistrationPaymentStatus, number>;
    for (const status of registrationPaymentStatuses) {
      const count = (counts as Record<string, unknown>)[status];
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0)
        return fail();
      statusCounts[status] = count;
    }
    return {
      currency: item.currency,
      totalPayments: item.totalPayments,
      verifiedAmount: item.verifiedAmount,
      statusCounts,
    };
  });
  return { identity, totalPayments: row.totalPayments, currencies };
}
