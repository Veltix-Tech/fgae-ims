import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'

export interface VolunteerAttendanceHistoryRecord {
  id: string
  activityDate: string
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED'
  verifiedAt: string | null
  verifiedBy: string | null
  projectName: string
  branchName: string
  assignmentId: string
}

type Raw = Record<string, unknown>

export const volunteerAttendanceHistoryService = {
  async load(signal?: AbortSignal) {
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!identity.grants.some(g => g.role === 'VOLUNTEER') || identity.accountState !== 'ACTIVE' || identity.mustChangePassword) {
      throw new AreaError('FORBIDDEN')
    }
    const value = await client.organization('/api/volunteer-attendance/my/history?page=1&limit=100', 'GET', undefined, signal) as unknown as Raw[]
    return Array.isArray(value) ? value.map(record => {
      const assignment = record.assignment as Raw
      const project = assignment.project as Raw
      const branch = assignment.branch as Raw
      const verifier = record.verifiedBy as Raw | null
      return {
        id: String(record.id),
        activityDate: String(record.activityDate).slice(0, 10),
        status: record.status as VolunteerAttendanceHistoryRecord['status'],
        verificationStatus: record.verificationStatus as VolunteerAttendanceHistoryRecord['verificationStatus'],
        verifiedAt: record.verifiedAt ? String(record.verifiedAt) : null,
        verifiedBy: verifier ? String(verifier.firstName ?? verifier.email ?? verifier.id) : null,
        projectName: String(project.name),
        branchName: String(branch.name),
        assignmentId: String(assignment.id),
      } satisfies VolunteerAttendanceHistoryRecord
    }) : []
  },
}
