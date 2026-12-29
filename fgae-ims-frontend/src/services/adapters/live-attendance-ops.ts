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
      await client.organization('/api/v1/volunteer-attendance/my/today', 'GET', undefined, signal),
      identity,
    )
  },
  async markToday(input, signal) {
    const identity = await guardToday(signal)
    if (!canMarkAttendanceToday(identity)) throw new AreaError('FORBIDDEN')
    return mapAttendanceMarked(
      await client.organization('/api/v1/volunteer-attendance/mark', 'POST', input, signal),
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
    const path = filters.projectId
      ? `/api/v1/volunteer-attendance/reports/projects/${encodeURIComponent(filters.projectId)}${suffix}`
      : filters.volunteerId
        ? `/api/v1/volunteer-attendance/reports/volunteers/${encodeURIComponent(filters.volunteerId)}/summary${suffix}`
        : `/api/v1/volunteer-attendance${suffix}`
    return mapAttendanceReports(await client.organization(path, 'GET', undefined, signal), identity)
  },
}
