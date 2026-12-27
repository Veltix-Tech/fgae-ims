import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword

export function canReadAttendanceToday(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => ['VOLUNTEER', 'FIELD_SUPERVISOR', 'BRANCH_MANAGER'].includes(g.role)))
  )
}

export function canMarkAttendanceToday(identity: Identity): boolean {
  return ready(identity) && (isGlobalAdmin(identity) || identity.grants.some(g => g.role === 'VOLUNTEER'))
}

export function canReadAttendanceReports(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g =>
        ['AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR', 'HR'].includes(g.role),
      ))
  )
}

export interface TodayAssignmentOption {
  assignmentId: string
  activityTitle: string
  projectName: string
  branchName: string
  volunteerId: string
  volunteerName: string
  markedToday: boolean
  todayStatus: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | null
  todayVerification: 'PENDING' | 'VERIFIED' | 'REJECTED' | null
}

export interface AttendanceTodaySnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  todayDate: string
  canMark: boolean
  assignments: TodayAssignmentOption[]
}

export interface AttendanceReportRow {
  id: string
  date: string
  volunteerId: string
  volunteerName: string
  projectId: string
  projectName: string
  activityTitle: string
  branchName: string
  attendance: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  verification: 'PENDING' | 'VERIFIED' | 'REJECTED'
}

export interface AttendanceReportsSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  timezone: 'Africa/Addis_Ababa'
  projectOptions: { id: string; name: string }[]
  volunteerOptions: { id: string; name: string }[]
  filters: { projectId: string; volunteerId: string; startDate: string; endDate: string }
  totals: {
    total: number
    present: number
    absent: number
    late: number
    excused: number
    verified: number
    pending: number
    rejected: number
  }
  rows: AttendanceReportRow[]
}

export interface AttendanceOpsService {
  loadToday(signal?: AbortSignal): Promise<AttendanceTodaySnapshot>
  markToday(
    input: { assignmentId: string; idempotencyKey: string },
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; assignmentId: string; date: string; replayed: boolean }>
  loadReports(
    filters: { projectId?: string; volunteerId?: string; startDate?: string; endDate?: string },
    signal?: AbortSignal,
  ): Promise<AttendanceReportsSnapshot>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

export function mapAttendanceToday(value: unknown, identity: Identity): AttendanceTodaySnapshot {
  const d = value as AttendanceTodaySnapshot
  if (!canReadAttendanceToday(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(d.todayDate) ||
    typeof d.canMark !== 'boolean' || !Array.isArray(d.assignments)
  ) return fail()
  return { ...d, identity }
}

export function mapAttendanceMarked(value: unknown, identity: Identity) {
  const d = value as { assignmentId: string; date: string; replayed: boolean }
  if (!canMarkAttendanceToday(identity)) return fail()
  if (!d || hasSecretKey(d) || !text(d.assignmentId) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || typeof d.replayed !== 'boolean') {
    return fail()
  }
  return { identity, assignmentId: d.assignmentId, date: d.date, replayed: d.replayed }
}

export function mapAttendanceReports(value: unknown, identity: Identity): AttendanceReportsSnapshot {
  const d = value as AttendanceReportsSnapshot
  if (!canReadAttendanceReports(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || d.timezone !== 'Africa/Addis_Ababa' ||
    !d.totals || !Array.isArray(d.rows) || !Array.isArray(d.projectOptions) || !Array.isArray(d.volunteerOptions)
  ) return fail()
  return { ...d, identity }
}

function csvCell(value: string | number): string {
  const s = String(value)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}

export function buildAttendanceReportCsv(
  snapshot: AttendanceReportsSnapshot,
  headers: { date: string; volunteer: string; project: string; activity: string; branch: string; attendance: string; verification: string },
  meta: { generatedLabel: string; timezoneLabel: string; rowsLabel: string },
  statusLabel: (s: string) => string,
): string {
  const lines = [
    [meta.generatedLabel, snapshot.generatedAt].map(csvCell).join(','),
    [meta.timezoneLabel, snapshot.timezone].map(csvCell).join(','),
    [meta.rowsLabel, snapshot.rows.length].map(csvCell).join(','),
    '',
    [headers.date, headers.volunteer, headers.project, headers.activity, headers.branch, headers.attendance, headers.verification].map(csvCell).join(','),
    ...snapshot.rows.map(r =>
      [r.date, r.volunteerName, r.projectName, r.activityTitle, r.branchName, statusLabel(r.attendance), statusLabel(r.verification)]
        .map(csvCell)
        .join(','),
    ),
  ]
  return `\uFEFF${lines.join('\r\n')}`
}
