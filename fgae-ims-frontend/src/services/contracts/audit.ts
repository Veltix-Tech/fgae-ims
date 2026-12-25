import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'
import { csvCell } from './reports'

export const auditModules = [
  'ACTIVITIES',
  'ASSIGNMENTS',
  'ATTENDANCE',
  'PERSONNEL',
  'MEMBERSHIPS',
  'BUDGETS',
  'ALLOWANCES',
  'PAYOUTS',
  'PAYMENTS',
  'SETTINGS',
] as const
export type AuditModule = typeof auditModules[number]

export function canReadAudit(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && isGlobalAdmin(identity)
}

export interface AuditFilters {
  q: string
  module: string
  from: string
  to: string
}

export interface AuditEntry {
  id: string
  module: AuditModule
  recordId: string
  recordTitle: string
  action: string
  actorName: string
  at: string
  reason: string | null
  href: string | null
}

export interface AuditSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  timezone: 'Africa/Addis_Ababa'
  filters: AuditFilters
  entries: AuditEntry[]
}

export interface AuditService {
  load(filters: Partial<AuditFilters>, signal?: AbortSignal): Promise<AuditSnapshot>
}

export function normalizeAuditFilters(input: Partial<AuditFilters> = {}): AuditFilters {
  const dateOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  const clean = (v?: string) => (typeof v === 'string' ? v.trim().slice(0, 120) : '')
  const mod = clean(input.module)
  return {
    q: clean(input.q),
    module: auditModules.includes(mod as AuditModule) ? mod : '',
    from: dateOk(input.from),
    to: dateOk(input.to),
  }
}

export function auditQueryString(filters: AuditFilters): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v)
  const s = params.toString()
  return s ? `?${s}` : ''
}

const forbiddenKeys = ['password', 'salt', 'digest', 'hash', 'token', 'secret', 'documentBlob', 'blob']
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && forbiddenKeys.some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validMods = new Set<AuditModule>(auditModules)

export function mapAudit(value: unknown, identity: Identity): AuditSnapshot {
  const d = value as AuditSnapshot
  if (!canReadAudit(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !d.filters || !Array.isArray(d.entries)
  ) return fail()
  const seen = new Set<string>()
  for (const e of d.entries) {
    if (
      !e || hasSecretKey(e) || !text(e.id) || seen.has(e.id) ||
      !validMods.has(e.module) || !text(e.recordId) || !text(e.recordTitle) ||
      !text(e.action) || !text(e.actorName) || !instant(e.at) ||
      !(e.href === null || (typeof e.href === 'string' && e.href.startsWith('/') && !e.href.startsWith('//')))
    ) return fail()
    seen.add(e.id)
  }
  return { ...d, identity }
}

export function buildAuditCsv(input: {
  snapshot: AuditSnapshot
  headers: {
    at: string
    module: string
    action: string
    record: string
    actor: string
    reason: string
  }
  meta: {
    generatedLabel: string
    timezoneLabel: string
    rowsLabel: string
  }
  moduleLabel: (m: AuditModule) => string
}): string {
  const lines: string[] = [
    [input.meta.generatedLabel, input.snapshot.generatedAt].map(csvCell).join(','),
    [input.meta.timezoneLabel, input.snapshot.timezone].map(csvCell).join(','),
    [input.meta.rowsLabel, input.snapshot.entries.length].map(csvCell).join(','),
    '',
    [
      input.headers.at,
      input.headers.module,
      input.headers.action,
      input.headers.record,
      input.headers.actor,
      input.headers.reason,
    ].map(csvCell).join(','),
  ]
  for (const e of input.snapshot.entries) {
    lines.push([
      e.at,
      input.moduleLabel(e.module),
      e.action,
      e.recordTitle,
      e.actorName,
      e.reason ?? '',
    ].map(csvCell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}`
}
