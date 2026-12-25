import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadAttendance,
  canSubmitAttendance,
  mapAttendance,
  mapAttendanceCorrected,
  mapAttendanceDetail,
  mapAttendanceSubmissionContext,
  mapAttendanceSubmitted,
  mapAttendanceVerified,
  validateCorrectAttendance,
  validateSubmitAttendance,
  validateVerifyAttendance,
  type AttendanceService,
} from '../contracts/attendance'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendance(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const attendanceService: AttendanceService = {
  async load(signal) {
    const i = await guard(signal)
    return mapAttendance(await client.organization('/volunteer-attendance', 'GET', undefined, signal), i)
  },
  async submissionContext(signal) {
    const i = await guard(signal)
    if (!canSubmitAttendance(i)) throw new AreaError('FORBIDDEN')
    return mapAttendanceSubmissionContext(
      await client.organization('/volunteer-attendance/context', 'GET', undefined, signal),
      i,
    )
  },
  async detail(id, signal) {
    const i = await guard(signal)
    return mapAttendanceDetail(
      await client.organization(`/volunteer-attendance/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      i,
      id,
    )
  },
  async submit(input, signal) {
    const i = await guard(signal)
    if (!canSubmitAttendance(i)) throw new AreaError('FORBIDDEN')
    const next = validateSubmitAttendance(input)
    return mapAttendanceSubmitted(
      await client.organization('/volunteer-attendance', 'POST', next, signal),
      i,
      next,
    )
  },
  async update(input, signal) {
    const i = await guard(signal)
    if (!canSubmitAttendance(i)) throw new AreaError('FORBIDDEN')
    const next = validateCorrectAttendance(input)
    return mapAttendanceCorrected(
      await client.organization(`/volunteer-attendance/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      i,
      next,
    )
  },
  async verify(input, signal) {
    const i = await guard(signal)
    const next = validateVerifyAttendance(input)
    return mapAttendanceVerified(
      await client.organization(`/volunteer-attendance/${encodeURIComponent(next.id)}/verify`, 'PATCH', next, signal),
      i,
      next,
    )
  },
}
