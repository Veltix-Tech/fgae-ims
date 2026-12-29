import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canMarkAttendanceToday,
  canReadAttendanceReports,
  canReadAttendanceToday,
  mapAttendanceMarked,
  mapAttendanceReports,
  mapAttendanceToday,
  type AttendanceOpsService,
} from '../contracts/attendance-ops'

async function guardToday(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendanceToday(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardReports(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendanceReports(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const attendanceOpsService: AttendanceOpsService = {
  async loadToday(signal) {
    const identity = await guardToday(signal)
    return mapAttendanceToday(
      mapTodayResponse(await client.organization('/api/volunteer-attendance/my/today', 'GET', undefined, signal), identity),
      identity,
    )
  },
  async markToday(input, signal) {
    const identity = await guardToday(signal)
    if (!canMarkAttendanceToday(identity)) throw new AreaError('FORBIDDEN')
    return mapAttendanceMarked(
      mapMarkedResponse(await client.organization('/api/volunteer-attendance/mark', 'POST', { assignmentId: input.assignmentId }, signal), input),
      identity,
    )
  },
  async loadReports(filters, signal) {
    const identity = await guardReports(signal)
    const params = new URLSearchParams()
    if (filters.projectId) params.set('projectId', filters.projectId)
    if (filters.volunteerId) params.set('volunteerId', filters.volunteerId)
    if (filters.startDate) params.set('startDate', filters.startDate)
    if (filters.endDate) params.set('endDate', filters.endDate)
    const suffix = params.toString() ? `?${params}` : ''
    const path = `/api/volunteer-attendance${suffix}`
    return mapAttendanceReports(mapReportResponse(await client.organization(path, 'GET', undefined, signal), identity, filters), identity)
  },
}

type TodayResponse = {
  activityDate: string
  assignments: Array<{
    assignmentId: string
    project: { id: string; name: string }
    branch: { id: string; name: string }
    healthFacility: { id: string; name: string } | null
    attendanceStatus: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED'
    verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | null
    canMarkAttendance: boolean
  }>
}

const dateOnly = (value: unknown) => String(value).slice(0, 10)

function mapTodayResponse(value: unknown, identity: { id: string; name: string }) {
  const raw = value as TodayResponse
  return {
    ownerId: identity.id,
    complete: true as const,
    generatedAt: new Date().toISOString(),
    todayDate: dateOnly(raw.activityDate),
    canMark: true,
    assignments: raw.assignments.map(a => ({
      assignmentId: a.assignmentId,
      activityTitle: 'Volunteer deployment',
      projectName: a.project.name,
      branchName: a.branch.name,
      volunteerId: identity.id,
      volunteerName: identity.name,
      markedToday: a.attendanceStatus !== 'NOT_SUBMITTED',
      todayStatus: a.attendanceStatus === 'NOT_SUBMITTED' ? null : 'PRESENT' as const,
      todayVerification: a.verificationStatus,
    })),
  }
}

function mapMarkedResponse(value: unknown, input: { assignmentId: string }) {
  const raw = value as { activityDate?: unknown }
  return { assignmentId: input.assignmentId, date: dateOnly(raw.activityDate), replayed: false }
}

type ReportResponse = { attendance: Array<Record<string, unknown>> }

function mapReportResponse(value: unknown, identity: { id: string }, filters: { projectId?: string; volunteerId?: string; startDate?: string; endDate?: string }) {
  const raw = value as ReportResponse
  const rows = raw.attendance.map(record => {
    const assignment = record.assignment as Record<string, unknown>
    const volunteer = assignment.volunteer as Record<string, unknown>
    const person = volunteer.person as Record<string, unknown>
    const project = assignment.project as Record<string, unknown>
    const branch = assignment.branch as Record<string, unknown>
    return {
      id: String(record.id),
      date: dateOnly(record.activityDate),
      volunteerId: String(volunteer.id),
      volunteerName: [person.firstName, person.lastName, person.grandFatherName].filter(Boolean).join(' '),
      projectId: String(project.id),
      projectName: String(project.name),
      activityTitle: 'Volunteer deployment',
      branchName: String(branch.name),
      attendance: String(record.status) as 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED',
      verification: String(record.verificationStatus) as 'PENDING' | 'VERIFIED' | 'REJECTED',
    }
  })
  return {
    ownerId: identity.id,
    complete: true as const,
    generatedAt: new Date().toISOString(),
    timezone: 'Africa/Addis_Ababa' as const,
    projectOptions: [...new Map(rows.map(row => [row.projectId, { id: row.projectId, name: row.projectName }])).values()],
    volunteerOptions: [...new Map(rows.map(row => [row.volunteerId, { id: row.volunteerId, name: row.volunteerName }])).values()],
    filters: { projectId: filters.projectId ?? '', volunteerId: filters.volunteerId ?? '', startDate: filters.startDate ?? '', endDate: filters.endDate ?? '' },
    totals: {
      total: rows.length,
      present: rows.filter(row => row.attendance === 'PRESENT').length,
      absent: rows.filter(row => row.attendance === 'ABSENT').length,
      late: rows.filter(row => row.attendance === 'LATE').length,
      excused: rows.filter(row => row.attendance === 'EXCUSED').length,
      verified: rows.filter(row => row.verification === 'VERIFIED').length,
      pending: rows.filter(row => row.verification === 'PENDING').length,
      rejected: rows.filter(row => row.verification === 'REJECTED').length,
    },
    rows,
  }
}
