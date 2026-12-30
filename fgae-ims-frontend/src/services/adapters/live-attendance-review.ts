import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import type { Identity } from '../contracts/auth'

export interface StaffAttendanceRecord {
  id: string
  activityDate: string
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED'
  verifiedAt: string | null
  verifiedBy: string | null
  volunteerId: string
  volunteerName: string
  assignmentId: string
  projectId: string
  projectName: string
  branchName: string
  supervisorId: string | null
}

type RawRecord = Record<string, unknown>

const readRoles = ['SUPER_ADMIN', 'AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'FIELD_SUPERVISOR', 'HR']

export function canReadAttendanceReview(identity: Identity) {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && identity.grants.some(g => readRoles.includes(g.role))
}

export function canReviewAttendance(identity: Identity, record: StaffAttendanceRecord) {
  return identity.grants.some(g => g.role === 'FIELD_SUPERVISOR') && record.supervisorId === identity.id && record.verificationStatus === 'PENDING'
}

function normalize(value: unknown): StaffAttendanceRecord {
  const record = value as RawRecord
  const assignment = record.assignment as RawRecord
  const volunteer = assignment.volunteer as RawRecord
  const person = volunteer.person as RawRecord
  const project = assignment.project as RawRecord
  const branch = assignment.branch as RawRecord
  const verifier = record.verifiedBy as RawRecord | null
  return {
    id: String(record.id),
    activityDate: String(record.activityDate).slice(0, 10),
    status: record.status as StaffAttendanceRecord['status'],
    verificationStatus: record.verificationStatus as StaffAttendanceRecord['verificationStatus'],
    verifiedAt: record.verifiedAt ? String(record.verifiedAt) : null,
    verifiedBy: verifier ? String(verifier.name ?? verifier.email ?? verifier.id) : null,
    volunteerId: String(volunteer.id),
    volunteerName: [person.firstName, person.lastName, person.grandFatherName].filter(Boolean).join(' '),
    assignmentId: String(assignment.id),
    projectId: String(project.id),
    projectName: String(project.name),
    branchName: String(branch.name),
    supervisorId: assignment.supervisorId ? String(assignment.supervisorId) : null,
  }
}

function query(filters: { startDate?: string; endDate?: string; volunteerId?: string; projectId?: string }) {
  const params = new URLSearchParams()
  if (filters.startDate) params.set('startDate', filters.startDate)
  if (filters.endDate) params.set('endDate', filters.endDate)
  if (filters.volunteerId) params.set('volunteerId', filters.volunteerId)
  if (filters.projectId) params.set('projectId', filters.projectId)
  const suffix = params.toString()
  return suffix ? `?${suffix}` : ''
}

async function identityOrThrow(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendanceReview(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const attendanceReviewService = {
  async load(filters: { startDate?: string; endDate?: string; volunteerId?: string; projectId?: string }, signal?: AbortSignal) {
    const identity = await identityOrThrow(signal)
    const value = await client.organization(`/api/volunteer-attendance${query(filters)}`, 'GET', undefined, signal) as unknown as RawRecord[]
    return { identity, records: Array.isArray(value) ? value.map(normalize) : [] }
  },
  async decide(record: StaffAttendanceRecord, decision: 'verify' | 'reject', signal?: AbortSignal) {
    const identity = await identityOrThrow(signal)
    if (!canReviewAttendance(identity, record)) throw new AreaError('FORBIDDEN')
    await client.organization(`/api/volunteer-attendance/${encodeURIComponent(record.id)}/${record.activityDate}/${decision}`, 'PATCH', undefined, signal)
    return identity
  },
}
