import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const reportStatuses = [
  'PENDING',
  'VERIFIED',
  'APPROVED',
  'PROCESSING',
  'PAID',
  'SUCCESSFUL',
  'RETURNED',
  'REJECTED',
  'FAILED',
  'CANCELLED',
  'ACTIVE',
  'DRAFT',
  'COMPLETED',
] as const
export type ReportStatus = typeof reportStatuses[number]

export const reportModules = [
  'VOLUNTEERS',
  'APPLICATIONS',
  'MEMBERSHIPS',
  'ASSIGNMENTS',
  'ATTENDANCE',
  'ALLOWANCES',
  'PAYOUTS',
  'PAYMENTS',
  'PERSONNEL',
] as const
export type ReportModule = typeof reportModules[number]

const reportRoles = new Set([
  'HR',
  'AREA_MANAGER',
  'BRANCH_MANAGER',
  'VOLUNTEER_MANAGER',
  'PROJECT_MANAGER',
  'FINANCE_OFFICER',
])

export function canReadReports(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          reportRoles.has(g.role) &&
          ['global', 'area', 'branch', 'project'].includes(g.scope.kind),
      ))
  )
}

export interface ReportFilters {
  from: string
  to: string
  area: string
  branch: string
  facility: string
  project: string
  status: string
}

export interface ReportOption {
  id: string
  name: string
}

export interface ReportMetrics {
  activeVolunteers: number | null
  applicationsAwaitingReview: number | null
  activeAssignments: number | null
  attendancePending: number | null
  attendanceVerified: number | null
  attendanceRejected: number | null
  attendanceTotal: number | null
  attendanceApprovalRate: number | null
  pendingAllowances: number | null
  confirmedCollectionsMinor: number | null
  confirmedPayoutsMinor: number | null
}

export interface ReportBudgetRow {
  id: string
  code: string
  title: string
  projectName: string
  branchName: string
  status: string
  allocatedMinor: number
  committedMinor: number
  availableMinor: number
  href: string | null
}

export interface ReportRow {
  id: string
  module: ReportModule
  title: string
  scopeLabel: string
  date: string
  status: string
  amountMinor: number | null
  currency: 'ETB' | null
  href: string | null
}

export interface ReportSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  timezone: 'Africa/Addis_Ababa'
  currency: 'ETB'
  filters: ReportFilters
  options: {
    areas: ReportOption[]
    branches: ReportOption[]
    facilities: ReportOption[]
    projects: ReportOption[]
  }
  metrics: ReportMetrics
  budgets: ReportBudgetRow[]
  rows: ReportRow[]
}

export interface ReportService {
  load(filters: Partial<ReportFilters>, signal?: AbortSignal): Promise<ReportSnapshot>
}

export function normalizeReportFilters(input: Partial<ReportFilters> = {}): ReportFilters {
  const dateOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  const clean = (v?: string) => (typeof v === 'string' ? v.trim().slice(0, 120) : '')
  const status = clean(input.status)
  return {
    from: dateOk(input.from),
    to: dateOk(input.to),
    area: clean(input.area),
    branch: clean(input.branch),
    facility: clean(input.facility),
    project: clean(input.project),
    status: reportStatuses.includes(status as ReportStatus) ? status : '',
  }
}

export function reportQueryString(filters: ReportFilters): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filters)) {
    if (v) params.set(k, v)
  }
  const s = params.toString()
  return s ? `?${s}` : ''
}

const MAX_ETB_MINOR = 99_999_999_999
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const safeCount = (v: unknown): v is number | null => v === null || (Number.isSafeInteger(v) && Number(v) >= 0)
const safeMoney = (v: unknown): v is number | null => v === null || (Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= MAX_ETB_MINOR)
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

export function mapReports(value: unknown, identity: Identity): ReportSnapshot {
  const d = value as ReportSnapshot
  if (!canReadReports(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || d.currency !== 'ETB' ||
    !d.filters || !d.options || !d.metrics ||
    !Array.isArray(d.budgets) || !Array.isArray(d.rows) ||
    !safeCount(d.metrics.activeVolunteers) ||
    !safeCount(d.metrics.applicationsAwaitingReview) ||
    !safeCount(d.metrics.activeAssignments) ||
    !safeCount(d.metrics.attendancePending) ||
    !safeCount(d.metrics.attendanceVerified) ||
    !safeCount(d.metrics.attendanceRejected) ||
    !safeCount(d.metrics.attendanceTotal) ||
    !(d.metrics.attendanceApprovalRate === null || (typeof d.metrics.attendanceApprovalRate === 'number' && Number.isFinite(d.metrics.attendanceApprovalRate) && d.metrics.attendanceApprovalRate >= 0 && d.metrics.attendanceApprovalRate <= 100)) ||
    !safeCount(d.metrics.pendingAllowances) ||
    !safeMoney(d.metrics.confirmedCollectionsMinor) ||
    !safeMoney(d.metrics.confirmedPayoutsMinor)
  ) return fail()
  for (const r of d.rows) {
    if (!r || hasSecretKey(r) || !text(r.id) || !text(r.title) || !text(r.date) || !text(r.status) || !safeMoney(r.amountMinor)) {
      return fail()
    }
  }
  return { ...d, identity }
}

/** Escape a CSV cell safely against quotes, newlines, and spreadsheet formula injection. */
export function csvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return ''
  let s = String(raw)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[",\r\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`
  return s
}

export function buildReportCsv(input: {
  snapshot: ReportSnapshot
  headers: {
    module: string
    title: string
    scope: string
    date: string
    status: string
    amount: string
    currency: string
  }
  meta: {
    generatedLabel: string
    timezoneLabel: string
    currencyLabel: string
    filtersLabel: string
    rowsLabel: string
    filtersValue: string
  }
  moduleLabel: (m: ReportModule) => string
  statusLabel: (s: string) => string
}): string {
  const lines: string[] = [
    [input.meta.generatedLabel, input.snapshot.generatedAt].map(csvCell).join(','),
    [input.meta.timezoneLabel, input.snapshot.timezone].map(csvCell).join(','),
    [input.meta.currencyLabel, input.snapshot.currency].map(csvCell).join(','),
    [input.meta.filtersLabel, input.meta.filtersValue].map(csvCell).join(','),
    [input.meta.rowsLabel, input.snapshot.rows.length].map(csvCell).join(','),
    '',
    [
      input.headers.module,
      input.headers.title,
      input.headers.scope,
      input.headers.date,
      input.headers.status,
      input.headers.amount,
      input.headers.currency,
    ].map(csvCell).join(','),
  ]
  for (const r of input.snapshot.rows) {
    lines.push([
      input.moduleLabel(r.module),
      r.title,
      r.scopeLabel,
      r.date,
      input.statusLabel(r.status),
      r.amountMinor === null ? '' : (r.amountMinor / 100).toFixed(2),
      r.currency ?? '',
    ].map(csvCell).join(','))
  }
  // UTF-8 BOM ensures Excel decodes Ethiopic/Amharic headings accurately.
  return `\uFEFF${lines.join('\r\n')}`
}
