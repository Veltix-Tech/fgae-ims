import type { Identity } from './auth'
import { AreaError, canCreateArea } from './areas'
import { assignmentStates, type AssignmentState } from './assignments'
import { validProjectDate } from './projects'

export const attendanceStatuses = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const
export type AttendanceStatus = typeof attendanceStatuses[number]

export const verificationStatuses = ['PENDING', 'VERIFIED', 'REJECTED'] as const
export type VerificationStatus = typeof verificationStatuses[number]

export const attendanceLocationStates = ['CAPTURED', 'DENIED', 'TIMEOUT', 'UNAVAILABLE', 'LOW_ACCURACY', 'NOT_REQUESTED'] as const
export type AttendanceLocationState = typeof attendanceLocationStates[number]

export const attendanceVariants = ['global', 'supervisor', 'volunteer', 'branch', 'area', 'volunteer_manager', 'project'] as const
export type AttendanceVariant = typeof attendanceVariants[number]

export interface AttendanceHistoryEntry {
  id: string
  actorId: string
  actor: string
  at: string
  action: 'SUBMIT' | 'VERIFY' | 'REJECT' | 'RESUBMIT' | 'CORRECT'
  verification: VerificationStatus
  reason: string | null
  override?: boolean
}

export interface AttendanceRecord {
  id: string
  assignmentId: string
  activityId: string
  activityCode: string
  activityTitle: string
  projectId: string | null
  projectName: string | null
  areaId: string
  areaName: string
  branchId: string
  branchName: string
  facilityId: string | null
  facilityName: string | null
  volunteerId: string
  volunteerName: string
  assignmentState: AssignmentState
  assignmentSupervisorId: string | null
  assignmentSupervisorName: string | null
  historicalSupervisorIds: string[]
  date: string
  checkInTime: string | null
  checkOutTime: string | null
  attendance: AttendanceStatus
  verification: VerificationStatus
  evidence: boolean
  evidenceLabel: string | null
  locationState: AttendanceLocationState
  locationNote: string | null
  notes: string
  reviewedById: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  decisionReason: string | null
  overrideByAdmin: boolean
  canReview: boolean
  version: number
  submittedAt: string
  updatedAt: string
  history: AttendanceHistoryEntry[]
}

export interface AttendanceBranchOption {
  id: string
  areaId: string
  name: string
}

export interface AttendanceSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  variant: AttendanceVariant
  branches: AttendanceBranchOption[]
  records: AttendanceRecord[]
}

export interface VerifyAttendanceInput {
  id: string
  version: number
  decision: 'VERIFIED' | 'REJECTED'
  reason: string
  idempotencyKey: string
}

export interface AttendanceService {
  load(signal?: AbortSignal): Promise<AttendanceSnapshot>
  verify(
    input: VerifyAttendanceInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: AttendanceRecord; snapshot: AttendanceSnapshot; replayed: boolean }>
}

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hhmm = (v: unknown) => v === null || (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v))
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const hasPiiKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['email', 'phone', 'birthDate', 'gender', 'documents', 'latitude', 'longitude', 'lat', 'lng'].some(k => k in v)

export function canReadAttendance(i: Identity): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g =>
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id) ||
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id) ||
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id) ||
    (g.role === 'VOLUNTEER_MANAGER' && ['global', 'area', 'branch'].includes(g.scope.kind) && (g.scope.kind !== 'global' || g.scope.id === '*') && !!g.scope.id) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!g.scope.id))
}

export function canReadAttendanceRecord(
  i: Identity,
  r: Pick<AttendanceRecord, 'areaId' | 'branchId' | 'projectId' | 'volunteerId' | 'assignmentSupervisorId' | 'reviewedById'> & {
    historicalSupervisorIds?: readonly string[]
  },
): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(g =>
    (g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id &&
      (r.assignmentSupervisorId === i.id || r.reviewedById === i.id || (r.historicalSupervisorIds?.includes(i.id) ?? false))) ||
    (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id && r.volunteerId === i.id) ||
    (g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && g.scope.id === r.branchId) ||
    (g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && g.scope.id === r.areaId) ||
    (g.role === 'VOLUNTEER_MANAGER' && (
      (g.scope.kind === 'global' && g.scope.id === '*') ||
      (g.scope.kind === 'area' && g.scope.id === r.areaId) ||
      (g.scope.kind === 'branch' && g.scope.id === r.branchId)
    )) ||
    (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && !!r.projectId && g.scope.id === r.projectId))
}

export function canVerifyAttendanceRecord(
  i: Identity,
  r: Pick<AttendanceRecord, 'assignmentSupervisorId'>,
): boolean {
  if (canCreateArea(i)) return true
  if (!ready(i)) return false
  return i.grants.some(
    g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id && r.assignmentSupervisorId === i.id,
  )
}

export function attendanceVariant(i: Identity): AttendanceVariant {
  if (canCreateArea(i)) return 'global'
  if (i.grants.some(g => g.role === 'FIELD_SUPERVISOR' && g.scope.kind === 'supervision' && g.scope.id === i.id)) return 'supervisor'
  if (i.grants.some(g => g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === i.id)) return 'volunteer'
  if (i.grants.some(g => g.role === 'BRANCH_MANAGER' && g.scope.kind === 'branch' && !!g.scope.id)) return 'branch'
  if (i.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id)) return 'area'
  if (i.grants.some(g => g.role === 'VOLUNTEER_MANAGER')) return 'volunteer_manager'
  return 'project'
}

export type VerifyBlockCode = 'forbidden' | 'notPending' | 'reasonRequired' | 'overrideReasonRequired' | null

export function verifyReasonRequired(
  decision: 'VERIFIED' | 'REJECTED',
  record: Pick<AttendanceRecord, 'assignmentSupervisorId'>,
  identity: Identity,
): boolean {
  if (decision === 'REJECTED') return true
  return canCreateArea(identity) && record.assignmentSupervisorId !== identity.id
}

export function attendanceVerifyBlocked(
  input: Pick<VerifyAttendanceInput, 'decision' | 'reason'>,
  record: Pick<AttendanceRecord, 'verification' | 'assignmentSupervisorId'>,
  identity: Identity,
): VerifyBlockCode {
  if (!canVerifyAttendanceRecord(identity, record)) return 'forbidden'
  if (record.verification !== 'PENDING') return 'notPending'
  if (input.reason.trim().length < 5) {
    if (input.decision === 'REJECTED') return 'reasonRequired'
    if (canCreateArea(identity) && record.assignmentSupervisorId !== identity.id) return 'overrideReasonRequired'
  }
  return null
}

export function normalizeVerifyAttendance(input: VerifyAttendanceInput): VerifyAttendanceInput {
  return {
    id: input.id.trim(),
    version: input.version,
    decision: input.decision,
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function validateVerifyAttendance(
  input: VerifyAttendanceInput,
  context?: { identity: Identity; record: AttendanceRecord },
): VerifyAttendanceInput {
  const n = normalizeVerifyAttendance(input)
  if (
    !n.id ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    (n.decision !== 'VERIFIED' && n.decision !== 'REJECTED') ||
    n.reason.length > 500 ||
    !n.idempotencyKey ||
    n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  if (n.decision === 'REJECTED' && n.reason.length < 5) throw new AreaError('VALIDATION')

  if (context) {
    const blocked = attendanceVerifyBlocked(n, context.record, context.identity)
    if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
    if (blocked === 'notPending') throw new AreaError('CONFLICT')
    if (blocked) throw new AreaError('VALIDATION')
  }
  return n
}

function validateRecord(r: AttendanceRecord, identity: Identity): boolean {
  if (
    !r || hasPiiKey(r) || !text(r.id) || !text(r.assignmentId) || !text(r.activityId) ||
    !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(r.activityCode) || !text(r.activityTitle) ||
    !(r.projectId === null && r.projectName === null || (text(r.projectId) && text(r.projectName))) ||
    !text(r.areaId) || !text(r.areaName) || !text(r.branchId) || !text(r.branchName) ||
    !(r.facilityId === null && r.facilityName === null || (text(r.facilityId) && text(r.facilityName))) ||
    !text(r.volunteerId) || !text(r.volunteerName) ||
    !assignmentStates.includes(r.assignmentState) ||
    !(r.assignmentSupervisorId === null && r.assignmentSupervisorName === null || (text(r.assignmentSupervisorId) && text(r.assignmentSupervisorName))) ||
    !Array.isArray(r.historicalSupervisorIds) || r.historicalSupervisorIds.some(s => !text(s)) ||
    new Set(r.historicalSupervisorIds).size !== r.historicalSupervisorIds.length ||
    !validProjectDate(r.date) ||
    !hhmm(r.checkInTime) || !hhmm(r.checkOutTime) ||
    !attendanceStatuses.includes(r.attendance) ||
    !verificationStatuses.includes(r.verification) ||
    typeof r.evidence !== 'boolean' || !(r.evidenceLabel === null || text(r.evidenceLabel)) ||
    !attendanceLocationStates.includes(r.locationState) ||
    !(r.locationNote === null || typeof r.locationNote === 'string') ||
    typeof r.notes !== 'string' ||
    !(r.reviewedById === null && r.reviewedByName === null && r.reviewedAt === null || (text(r.reviewedById) && text(r.reviewedByName) && instant(r.reviewedAt))) ||
    !(r.decisionReason === null || typeof r.decisionReason === 'string') ||
    typeof r.overrideByAdmin !== 'boolean' ||
    r.canReview !== (r.verification === 'PENDING' && canVerifyAttendanceRecord(identity, r)) ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.submittedAt) || !instant(r.updatedAt) || Date.parse(r.updatedAt) < Date.parse(r.submittedAt) ||
    !Array.isArray(r.history) || !canReadAttendanceRecord(identity, r)
  ) return false

  if ((r.attendance === 'PRESENT' || r.attendance === 'LATE') && (!r.checkInTime || !r.checkOutTime || r.checkInTime >= r.checkOutTime)) return false
  if (r.checkInTime && r.checkOutTime && r.checkInTime >= r.checkOutTime) return false
  if (r.verification !== 'PENDING' && !r.reviewedById) return false

  const seenHist = new Set<string>()
  let prev = r.submittedAt
  for (const h of r.history) {
    if (
      !h || !text(h.id) || seenHist.has(h.id) || !text(h.actorId) || !text(h.actor) ||
      !instant(h.at) || Date.parse(h.at) < Date.parse(prev) || Date.parse(h.at) > Date.parse(r.updatedAt) ||
      !['SUBMIT', 'VERIFY', 'REJECT', 'RESUBMIT', 'CORRECT'].includes(h.action) ||
      !verificationStatuses.includes(h.verification) ||
      !(h.reason === null || typeof h.reason === 'string')
    ) return false
    seenHist.add(h.id)
    prev = h.at
  }
  return true
}

export function mapAttendance(value: unknown, identity: Identity): AttendanceSnapshot {
  const d = value as AttendanceSnapshot
  if (
    !d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !canReadAttendance(identity) ||
    !attendanceVariants.includes(d.variant) || !Array.isArray(d.branches) || !Array.isArray(d.records)
  ) return fail()

  const branchIds = new Set<string>()
  for (const b of d.branches) {
    if (!b || !text(b.id) || branchIds.has(b.id) || !text(b.areaId) || !text(b.name)) return fail()
    branchIds.add(b.id)
  }

  const seen = new Set<string>()
  for (const r of d.records) {
    if (!r || seen.has(r.id) || !validateRecord(r, identity)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapAttendanceVerified(value: unknown, identity: Identity, input: VerifyAttendanceInput) {
  const d = value as { record: AttendanceRecord; snapshot: AttendanceSnapshot; replayed: boolean }
  const n = validateVerifyAttendance(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapAttendance(d.snapshot, identity)
  const r = d.record
  const last = r?.history.at(-1)
  if (
    !r || !validateRecord(r, identity) ||
    r.id !== n.id ||
    r.verification !== n.decision ||
    r.reviewedById !== identity.id ||
    r.version !== n.version + 1 ||
    !canVerifyAttendanceRecord(identity, r) ||
    !last || last.actorId !== identity.id || last.verification !== n.decision ||
    last.action !== (n.decision === 'VERIFIED' ? 'VERIFY' : 'REJECT') ||
    !snapshot.records.some(row => row.id === r.id)
  ) return fail()
  return { identity, record: r, snapshot, replayed: d.replayed }
}
