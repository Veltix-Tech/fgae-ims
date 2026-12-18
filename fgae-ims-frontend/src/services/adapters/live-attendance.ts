import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadAttendance,
  mapAttendance,
  mapAttendanceVerified,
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
