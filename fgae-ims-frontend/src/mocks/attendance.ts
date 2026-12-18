import { authService } from './auth'
import { accounts } from './identities'
import { readApplication } from './application'
import { readRegisteredIdentities, readVolunteerMaintenance } from './credentials'
import { directoryUsers } from './portfolio'
import {
  lockedOrganization,
  organizationActivities,
  organizationAreas,
  organizationAssignments,
  organizationAttendance,
  organizationBranches,
  organizationFacilities,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredAssignment,
  type StoredAttendance,
} from './organization-store'
import { AreaError, canCreateArea } from '../services/contracts/areas'
import {
  attendanceVariant,
  canReadAttendance,
  canReadAttendanceRecord,
  canVerifyAttendanceRecord,
  mapAttendance,
  mapAttendanceVerified,
  validateVerifyAttendance,
  type AttendanceBranchOption,
  type AttendanceRecord,
  type AttendanceService,
  type AttendanceSnapshot,
} from '../services/contracts/attendance'
import type { Identity } from '../services/contracts/auth'

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendance(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

function buildSnapshot(identity: Identity, storeOverride?: ReturnType<typeof readOrganization>): AttendanceSnapshot {
  const store = storeOverride ?? readOrganization()
  const areas = organizationAreas(store)
  const branches = organizationBranches(store)
  const projects = organizationProjects(store)
  const activities = organizationActivities(store)
  const assignments = organizationAssignments(store)
  const allAtt = organizationAttendance(store)
  const facilities = organizationFacilities(store)

  const areaMap = new Map(areas.map(a => [a.id, a.name]))
  const branchNameMap = new Map(branches.map(b => [b.id, b.name]))
  const projectMap = new Map(projects.map(p => [p.id, p.name]))
  const activityMap = new Map(activities.map(a => [a.id, a]))
  const assignmentMap = new Map(assignments.map(a => [a.id, a]))
  const facilityNameMap = new Map(facilities.map(f => [f.id, f.name]))

  const userNameMap = new Map(directoryUsers().map(u => [u.id, u.name]))
  for (const person of [...accounts, ...readRegisteredIdentities()]) {
    const maint = readVolunteerMaintenance(person.id)
    if (maint?.name) userNameMap.set(person.id, maint.name)
    else if (!userNameMap.has(person.id)) userNameMap.set(person.id, readApplication(person)?.fields.fullName ?? person.name)
  }

  const records: AttendanceRecord[] = allAtt
    .map((item): AttendanceRecord | null => {
      const assign = assignmentMap.get(item.assignmentId)
      if (!assign) return null
      const act = activityMap.get(assign.activityId)
      if (!act) return null
      const projName = act.projectId ? projectMap.get(act.projectId) ?? act.projectId : null
      const histSups = [...new Set([...(assign.historicalSupervisorIds ?? []), ...(assign.supervisorId ? [assign.supervisorId] : [])])]
      const currentSupervisorId = assign.supervisorId

      if (!canReadAttendanceRecord(identity, {
        areaId: assign.areaId,
        branchId: assign.branchId,
        projectId: act.projectId,
        volunteerId: assign.volunteerId,
        assignmentSupervisorId: currentSupervisorId,
        reviewedById: item.reviewedById,
        historicalSupervisorIds: assign.historicalSupervisorIds ?? [],
      })) return null

      return {
        id: item.id,
        assignmentId: item.assignmentId,
        activityId: act.id,
        activityCode: act.code,
        activityTitle: act.title,
        projectId: act.projectId,
        projectName: projName,
        areaId: assign.areaId,
        areaName: areaMap.get(assign.areaId) ?? assign.areaId,
        branchId: assign.branchId,
        branchName: branchNameMap.get(assign.branchId) ?? assign.branchId,
        facilityId: assign.facilityId,
        facilityName: assign.facilityId ? facilityNameMap.get(assign.facilityId) ?? assign.facilityId : null,
        volunteerId: assign.volunteerId,
        volunteerName: userNameMap.get(assign.volunteerId) ?? assign.volunteerId,
        assignmentState: assign.state,
        assignmentSupervisorId: currentSupervisorId,
        assignmentSupervisorName: currentSupervisorId ? userNameMap.get(currentSupervisorId) ?? currentSupervisorId : null,
        historicalSupervisorIds: histSups.filter(id => id !== currentSupervisorId),
        date: item.date,
        checkInTime: item.checkInTime,
        checkOutTime: item.checkOutTime,
        attendance: item.attendance,
        verification: item.verification,
        evidence: item.evidence,
        evidenceLabel: item.evidenceLabel,
        locationState: item.locationState,
        locationNote: item.locationNote,
        notes: item.notes,
        reviewedById: item.reviewedById,
        reviewedByName: item.reviewedByName,
        reviewedAt: item.reviewedAt,
        decisionReason: item.decisionReason,
        overrideByAdmin: item.overrideByAdmin,
        canReview: item.verification === 'PENDING' && canVerifyAttendanceRecord(identity, { assignmentSupervisorId: currentSupervisorId }),
        version: item.version,
        submittedAt: item.submittedAt,
        updatedAt: item.updatedAt,
        history: item.history,
      }
    })
    .filter((r): r is AttendanceRecord => !!r)
    .sort((a, b) => {
      const rank = (v: AttendanceRecord['verification']) => v === 'PENDING' ? 0 : v === 'REJECTED' ? 1 : 2
      return rank(a.verification) - rank(b.verification) || b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)
    })

  const visibleBranchIds = new Set(records.map(r => r.branchId))
  const branchOptions: AttendanceBranchOption[] = branches
    .filter(b => visibleBranchIds.has(b.id))
    .map(b => ({ id: b.id, areaId: b.areaId, name: b.name }))

  return mapAttendance({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    variant: attendanceVariant(identity),
    branches: branchOptions,
    records,
  }, identity)
}

export const attendanceService: AttendanceService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async verify(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const pre = validateVerifyAttendance(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'verify', ...rest })
      const store = readOrganization()
      const receipt = store.attendanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapAttendanceVerified({ ...(receipt.result as { record: AttendanceRecord; snapshot: AttendanceSnapshot }), replayed: true }, identity, pre)
      }

      const preSnapshot = buildSnapshot(identity, store)
      const target = preSnapshot.records.find(r => r.id === pre.id)
      const rawAttList = organizationAttendance(store)
      const rawTarget = rawAttList.find(a => a.id === pre.id)
      if (!rawTarget) throw new AreaError('NOT_FOUND')
      if (!target) throw new AreaError('FORBIDDEN')
      if (rawTarget.version !== pre.version) throw new AreaError('CONFLICT')

      const next = validateVerifyAttendance(pre, { identity, record: target })
      const at = new Date().toISOString()
      const override = canCreateArea(identity) && target.assignmentSupervisorId !== identity.id
      const updatedAtt: StoredAttendance = {
        ...rawTarget,
        verification: next.decision,
        reviewedById: identity.id,
        reviewedByName: identity.name,
        reviewedAt: at,
        decisionReason: next.reason || null,
        overrideByAdmin: override,
        version: rawTarget.version + 1,
        updatedAt: at,
        history: [
          ...rawTarget.history,
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            action: next.decision === 'VERIFIED' ? 'VERIFY' : 'REJECT',
            verification: next.decision,
            reason: next.reason || null,
            ...(override ? { override: true } : {}),
          },
        ],
      }

      // Preserve reviewer's historical link to the assignment even if supervisor later changes.
      const assignments = organizationAssignments(store)
      const nextAssignments: StoredAssignment[] = assignments.map(a =>
        a.id === updatedAtt.assignmentId && !(a.historicalSupervisorIds ?? []).includes(identity.id) && a.supervisorId === identity.id
          ? { ...a, historicalSupervisorIds: [...(a.historicalSupervisorIds ?? []), identity.id] }
          : a,
      )

      const current = await guard(signal)
      if (current.id !== identity.id || !canVerifyAttendanceRecord(current, target)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        assignments: nextAssignments,
        attendance: rawAttList.map(a => a.id === updatedAtt.id ? updatedAtt : a),
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === updatedAtt.id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        attendanceReceipts: { ...store.attendanceReceipts, [idempotencyKey]: { actor: identity.id, payload, id: updatedAtt.id, result } },
      })
      return mapAttendanceVerified(result, identity, next)
    })
  },
}
