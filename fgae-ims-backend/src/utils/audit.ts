import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { loadAccessContext } from "../modules/auth/accessService.js";

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "ACTIVATE"
  | "DEACTIVATE"
  | "VERIFY"
  | "REJECT"
  | "APPROVE"
  | "COMPLETE"
  | "TERMINATE"
  | "LOGIN"
  | "LOGOUT"
  | "OTHER";

export type AuditScope = {
  organizationId?: string;
  areaId?: string;
  branchId?: string;
};

export type AuditInput = {
  actorId?: string | null;
  targetUserId?: string | null;
  action: AuditAction | string;
  entity: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  changedFields?: string[];
  scope?: AuditScope;
  request?: Request;
  responseStatus?: number;
  metadata?: Record<string, unknown>;
};

const sensitiveKeyPattern =
  /(password|passcode|secret|token|authorization|cookie|credential|private.?key|card.?number|cvv|pin)/i;

const isSensitiveKey = (key: string): boolean => sensitiveKeyPattern.test(key);

const sanitizeValue = (value: unknown, key = "", seen = new WeakSet<object>()): unknown => {
  if (isSensitiveKey(key)) return "[REDACTED]";
  if (value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[CIRCULAR]";
  seen.add(value);

  if (value instanceof Date) return value.toISOString();
  if (
    typeof (value as { toString?: unknown }).toString === "function" &&
    value.constructor?.name === "Decimal"
  ) {
    return String(value);
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, "", seen));

  const record: Record<string, unknown> = {};
  for (const [childKey, childValue] of Object.entries(value)) {
    record[childKey] = sanitizeValue(childValue, childKey, seen);
  }
  return record;
};

export const sanitizeAuditValue = (value: unknown): unknown =>
  sanitizeValue(value);

export const getChangedFields = (
  oldValues: unknown,
  newValues: unknown,
): string[] => {
  if (!oldValues || !newValues) return [];
  if (typeof oldValues !== "object" || typeof newValues !== "object") return [];

  const oldRecord = sanitizeAuditValue(oldValues) as Record<string, unknown>;
  const newRecord = sanitizeAuditValue(newValues) as Record<string, unknown>;
  const keys = new Set([...Object.keys(oldRecord), ...Object.keys(newRecord)]);

  return [...keys].filter(
    (key) => JSON.stringify(oldRecord[key]) !== JSON.stringify(newRecord[key]),
  );
};

export const getAuditRequestId = (request: Request): string => {
  if (request.requestId) return request.requestId;
  const supplied = request.get("x-request-id")?.trim();
  return supplied || randomUUID();
};

export const createAuditLog = async (
  tx: Prisma.TransactionClient,
  input: AuditInput,
): Promise<void> => {
  let actorRole: string | null = null;
  if (input.actorId) {
    const context = await loadAccessContext(input.actorId);
    actorRole = context?.role ?? null;
  }

  const request = input.request;
  const oldValues =
    input.oldValues === undefined
      ? null
      : sanitizeAuditValue(input.oldValues);
  const newValues =
    input.newValues === undefined
      ? null
      : sanitizeAuditValue(input.newValues);
  const changedFields =
    input.changedFields ??
    getChangedFields(input.oldValues ?? null, input.newValues ?? null);

  const metadata: Record<string, unknown> = {
    actorRole,
    oldValues,
    newValues,
    changedFields,
    httpMethod: request?.method ?? null,
    endpoint: request?.originalUrl ?? null,
    requestId: request ? getAuditRequestId(request) : null,
    responseStatus: input.responseStatus ?? null,
    scope: input.scope ?? null,
    ...sanitizeAuditValue(input.metadata ?? {}) as Record<string, unknown>,
  };

  await tx.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      targetUserId: input.targetUserId ?? null,
      action: input.action,
      entityType: input.entity,
      entityId: input.entityId ?? null,
      metadata: metadata as Prisma.InputJsonObject,
      ipAddress: request?.ip ?? null,
      userAgent: request?.get("user-agent") ?? null,
    },
  });
};
