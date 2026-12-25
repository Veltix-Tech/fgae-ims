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
  canEditAttendanceRecord,
  canReadAttendance,
  canReadAttendanceRecord,
  canSubmitAttendance,
  canVerifyAttendanceRecord,
  mapAttendance,
  mapAttendanceCorrected,
  mapAttendanceDetail,
  mapAttendanceSubmissionContext,
  mapAttendanceSubmitted,
  mapAttendanceVerified,
  validateCorrectAttendance,
  validateSubmitAttendance,
  validateVerifyAttendance,
  type AttendanceAssignmentOption,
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

async function submitGuard(signal?: AbortSignal) {
  const i = await guard(signal)
  if (!canSubmitAttendance(i)) throw new AreaError('FORBIDDEN')
  return i
}

function activeVolunteerSet(store: ReturnType<typeof readOrganization>) {
  const active = new Set<string>()
  const identities = new Map([...accounts, ...readRegisteredIdentities()].map(p => [p.id, p]))
  for (const person of identities.values()) {
    const app = readApplication(person)
    if (app?.status !== 'APPROVED') continue
    const maint = readVolunteerMaintenance(person.id)
    const state = maint?.state ?? 'ACTIVE'
    if (state === 'ACTIVE') active.add(person.id)
  }
  void store
  return active
}

function buildSubmissionAssignments(identity: Identity, store = readOrganization()): AttendanceAssignmentOption[] {
  const areas = new Map(organizationAreas(store).map(a => [a.id, a]))
  const branches = new Map(organizationBranches(store).map(b => [b.id, b]))
  const projects = new Map(organizationProjects(store).map(p => [p.id, p]))
  const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
  const facilities = new Map(organizationFacilities(store).map(f => [f.id, f.name]))
  const allAtt = organizationAttendance(store)
  const activeVols = activeVolunteerSet(store)

  const userNameMap = new Map(directoryUsers().map(u => [u.id, u.name]))
  for (const person of [...accounts, ...readRegisteredIdentities()]) {
    const maint = readVolunteerMaintenance(person.id)
    if (maint?.name) userNameMap.set(person.id, maint.name)
    else if (!userNameMap.has(person.id)) userNameMap.set(person.id, readApplication(person)?.fields.fullName ?? person.name)
  }

  return organizationAssignments(store)
    .filter(a => {
      if (a.state !== 'ACTIVE') return false
      if (!canCreateArea(identity) && a.volunteerId !== identity.id) return false
      if (!activeVols.has(a.volunteerId)) return false
      const act = activities.get(a.activityId)
      const branch = branches.get(a.branchId)
      const area = areas.get(a.areaId)
      const project = act?.projectId ? projects.get(act.projectId) : null
      if (!act || !['OPEN', 'IN_PROGRESS'].includes(act.state)) return false
      if (!branch || branch.state !== 'ACTIVE' || !area || area.state !== 'ACTIVE') return false
      if (project && ['COMPLETED', 'CANCELLED'].includes(project.state)) return false
      return true
    })
    .map(a => {
      const act = activities.get(a.activityId)!
      const project = act.projectId ? projects.get(act.projectId) : undefined
      return {
        id: a.id,
        activityId: act.id,
        activityCode: act.code,
        activityTitle: act.title,
        projectId: act.projectId,
        projectName: project ? project.name : null,
        areaId: a.areaId,
        areaName: areas.get(a.areaId)?.name ?? a.areaId,
        branchId: a.branchId,
        branchName: branches.get(a.branchId)?.name ?? a.branchId,
        facilityId: a.facilityId,
        facilityName: a.facilityId ? facilities.get(a.facilityId) ?? a.facilityId : null,
        volunteerId: a.volunteerId,
        volunteerName: userNameMap.get(a.volunteerId) ?? a.volunteerId,
        supervisorId: a.supervisorId,
        supervisorName: a.supervisorId ? userNameMap.get(a.supervisorId) ?? a.supervisorId : null,
        startDate: a.startDate,
        endDate: a.endDate,
        existingDates: allAtt.filter(t => t.assignmentId === a.id).map(t => t.date),
      }
    })
}

export const attendanceService: AttendanceService = {
  async load(signal) {
    return buildSnapshot(await guard(signal))
  },

  async submissionContext(signal) {
    const identity = await submitGuard(signal)
    const store = readOrganization()
    return mapAttendanceSubmissionContext({
      ownerId: identity.id,
      generatedAt: new Date().toISOString(),
      assignments: buildSubmissionAssignments(identity, store),
    }, identity)
  },

  async detail(id, signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    const snapshot = buildSnapshot(identity, store)
    const record = snapshot.records.find(r => r.id === id)
    if (!record) {
      const exists = organizationAttendance(store).some(a => a.id === id)
      throw new AreaError(exists ? 'FORBIDDEN' : 'NOT_FOUND')
    }
    const assign = organizationAssignments(store).find(a => a.id === record.assignmentId)
    if (!assign) throw new AreaError('NOT_FOUND')
    const existingDates = organizationAttendance(store)
      .filter(a => a.assignmentId === record.assignmentId && a.id !== record.id)
      .map(a => a.date)
    return mapAttendanceDetail({
      ownerId: identity.id,
      generatedAt: snapshot.generatedAt,
      record,
      startDate: assign.startDate,
      endDate: assign.endDate,
      existingDates,
      canEdit: canEditAttendanceRecord(identity, record),
    }, identity, id)
  },

  async submit(input, signal) {
    return lockedOrganization(async () => {
      const identity = await submitGuard(signal)
      const pre = validateSubmitAttendance(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'submit', ...rest })
      const store = readOrganization()
      const receipt = store.attendanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapAttendanceSubmitted({ ...(receipt.result as { record: AttendanceRecord; snapshot: AttendanceSnapshot }), replayed: true }, identity, pre)
      }

      const options = buildSubmissionAssignments(identity, store)
      let selected = options.find(o => o.id === pre.assignmentId)
      if (!selected) {
        const rawAssign = organizationAssignments(store).find(a => a.id === pre.assignmentId)
        if (rawAssign && !canCreateArea(identity) && rawAssign.volunteerId !== identity.id) throw new AreaError('FORBIDDEN')
      }
      const next = validateSubmitAttendance(pre, { assignment: selected, identity })
      selected = selected!

      const at = new Date().toISOString()
      const newAtt: StoredAttendance = {
        id: `synthetic-attendance-${crypto.randomUUID()}`,
        assignmentId: selected.id,
        date: next.date,
        checkInTime: next.checkInTime,
        checkOutTime: next.checkOutTime,
        attendance: next.attendance,
        verification: 'PENDING',
        evidence: next.evidence,
        evidenceLabel: next.evidenceLabel,
        locationState: next.locationState,
        locationNote: next.locationNote,
        notes: next.notes,
        assignedSupervisorId: selected.supervisorId,
        reviewedById: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionReason: null,
        overrideByAdmin: false,
        version: 1,
        submittedAt: at,
        updatedAt: at,
        history: [
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            action: 'SUBMIT',
            verification: 'PENDING',
            reason: next.notes || next.locationNote || next.evidenceLabel || null,
          },
        ],
      }

      const current = await submitGuard(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        attendance: [...organizationAttendance(store), newAtt],
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === newAtt.id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        attendanceReceipts: { ...store.attendanceReceipts, [idempotencyKey]: { actor: identity.id, payload, id: newAtt.id, result } },
      })
      return mapAttendanceSubmitted(result, identity, next)
    })
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await submitGuard(signal)
      const pre = validateCorrectAttendance(input)
      const { idempotencyKey, ...rest } = pre
      const payload = JSON.stringify({ kind: 'update', ...rest })
      const store = readOrganization()
      const receipt = store.attendanceReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) throw new AreaError('CONFLICT')
        return mapAttendanceCorrected({ ...(receipt.result as { record: AttendanceRecord; snapshot: AttendanceSnapshot }), replayed: true }, identity, pre)
      }

      const preSnapshot = buildSnapshot(identity, store)
      const target = preSnapshot.records.find(r => r.id === pre.id)
      const rawAttList = organizationAttendance(store)
      const rawTarget = rawAttList.find(a => a.id === pre.id)
      if (!rawTarget) throw new AreaError('NOT_FOUND')
      if (!target) throw new AreaError('FORBIDDEN')
      if (rawTarget.version !== pre.version) throw new AreaError('CONFLICT')

      const assign = organizationAssignments(store).find(a => a.id === target.assignmentId)
      if (!assign) throw new AreaError('NOT_FOUND')
      const existingDates = rawAttList.filter(a => a.assignmentId === target.assignmentId && a.id !== target.id).map(a => a.date)
      const next = validateCorrectAttendance(pre, {
        old: target,
        startDate: assign.startDate,
        endDate: assign.endDate,
        existingDates,
        identity,
      })

      const at = new Date().toISOString()
      const action = rawTarget.verification === 'REJECTED' ? 'RESUBMIT' : 'CORRECT'
      const updatedAtt: StoredAttendance = {
        ...rawTarget,
        date: next.date,
        checkInTime: next.checkInTime,
        checkOutTime: next.checkOutTime,
        attendance: next.attendance,
        verification: 'PENDING',
        evidence: next.evidence,
        evidenceLabel: next.evidenceLabel,
        locationState: next.locationState,
        locationNote: next.locationNote,
        notes: next.notes,
        assignedSupervisorId: assign.supervisorId,
        reviewedById: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionReason: null,
        overrideByAdmin: false,
        version: rawTarget.version + 1,
        updatedAt: at,
        history: [
          ...rawTarget.history,
          {
            id: crypto.randomUUID(),
            actorId: identity.id,
            actor: identity.name,
            at,
            action,
            verification: 'PENDING',
            reason: next.correctionReason || null,
          },
        ],
      }

      const current = await submitGuard(signal)
      if (current.id !== identity.id || !canEditAttendanceRecord(current, target)) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const nextStore = {
        ...store,
        attendance: rawAttList.map(a => a.id === updatedAtt.id ? updatedAtt : a),
      }
      const nextSnapshot = buildSnapshot(identity, nextStore)
      const record = nextSnapshot.records.find(r => r.id === updatedAtt.id)!
      const result = { record, snapshot: nextSnapshot, replayed: false }
      writeOrganization({
        ...nextStore,
        attendanceReceipts: { ...store.attendanceReceipts, [idempotencyKey]: { actor: identity.id, payload, id: updatedAtt.id, result } },
      })
      return mapAttendanceCorrected(result, identity, next)
    })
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
