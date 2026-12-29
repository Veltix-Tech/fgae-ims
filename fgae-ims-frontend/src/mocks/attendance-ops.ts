import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationActivities,
  organizationAssignments,
  organizationAttendance,
  organizationBranches,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredAttendance,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import {
  canMarkAttendanceToday,
  canReadAttendanceReports,
  canReadAttendanceToday,
  mapAttendanceMarked,
  mapAttendanceReports,
  mapAttendanceToday,
  type AttendanceOpsService,
  type AttendanceReportRow,
} from '../services/contracts/attendance-ops'

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

function todayAddis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date())
}

async function guardToday(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendanceToday(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardReports(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadAttendanceReports(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const attendanceOpsService: AttendanceOpsService = {
  async loadToday(signal) {
    const identity = await guardToday(signal)
    const store = readOrganization()
    const names = userMap()
    const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
    const projects = new Map(organizationProjects(store).map(p => [p.id, p]))
    const branches = new Map(organizationBranches(store).map(b => [b.id, b]))
    const attendance = organizationAttendance(store)
    const todayDate = todayAddis()

    const assignments = organizationAssignments(store)
      .filter(a => a.state === 'ACTIVE')
      .filter(a => {
        if (isGlobalAdmin(identity)) return true
        if (identity.grants.some(g => g.role === 'BRANCH_MANAGER' && (g.scope.kind === 'global' || g.scope.id === a.branchId))) return true
        if (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR')) return !a.supervisorId || a.supervisorId === identity.id
        return a.volunteerId === identity.id
      })
      .map(a => {
        const act = activities.get(a.activityId)
        const proj = act?.projectId ? projects.get(act.projectId) : undefined
        const branch = branches.get(a.branchId)
        const existing = attendance.find(att => att.assignmentId === a.id && att.date === todayDate)
        return {
          assignmentId: a.id,
          activityTitle: act?.title ?? a.activityId,
          projectName: proj?.name ?? 'General outreach',
          branchName: branch?.name ?? a.branchId,
          volunteerId: a.volunteerId,
          volunteerName: names.get(a.volunteerId) ?? a.volunteerId,
          markedToday: !!existing,
          todayStatus: existing?.attendance ?? null,
          todayVerification: existing?.verification ?? null,
        }
      })

    return mapAttendanceToday(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        todayDate,
        canMark: canMarkAttendanceToday(identity),
        assignments,
      },
      identity,
    )
  },

  async markToday(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardToday(signal)
      if (!canMarkAttendanceToday(identity)) throw new AreaError('FORBIDDEN')
      if (!input.assignmentId?.trim() || !input.idempotencyKey?.trim()) throw new AreaError('VALIDATION')
      const store = readOrganization()
      const todayDate = todayAddis()
      const assignment = organizationAssignments(store).find(a => a.id === input.assignmentId)
      if (!assignment) throw new AreaError('NOT_FOUND')
      if (!isGlobalAdmin(identity) && assignment.volunteerId !== identity.id) throw new AreaError('FORBIDDEN')
      const list = organizationAttendance(store)
      const existing = list.find(att => att.assignmentId === assignment.id && att.date === todayDate)
      if (existing) {
        return mapAttendanceMarked({ assignmentId: assignment.id, date: todayDate, replayed: true }, identity)
      }

      const now = new Date().toISOString()
      const created: StoredAttendance = {
        id: `synthetic-att-today-${crypto.randomUUID().slice(0, 8)}`,
        assignmentId: assignment.id,
        date: todayDate,
        checkInTime: null,
        checkOutTime: null,
        attendance: 'PRESENT',
        verification: 'PENDING',
        evidence: false,
        evidenceLabel: null,
        locationState: 'UNAVAILABLE',
        locationNote: 'Marked via daily quick check-in.',
        notes: 'Daily attendance marked.',
        assignedSupervisorId: assignment.supervisorId,
        reviewedById: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionReason: null,
        overrideByAdmin: false,
        version: 1,
        submittedAt: now,
        updatedAt: now,
        history: [
          {
            id: `att-hist-${crypto.randomUUID().slice(0, 8)}`,
            actorId: identity.id,
            actor: identity.name,
            at: now,
            action: 'SUBMIT',
            verification: 'PENDING',
            reason: 'Daily attendance marked.',
          },
        ],
      }
      writeOrganization({ ...store, attendance: [...list, created] })
      return mapAttendanceMarked({ assignmentId: assignment.id, date: todayDate, replayed: false }, identity)
    })
  },

  async loadReports(filters, signal) {
    const identity = await guardReports(signal)
    const store = readOrganization()
    const names = userMap()
    const assignments = new Map(organizationAssignments(store).map(a => [a.id, a]))
    const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
    const projects = organizationProjects(store)
    const projectMap = new Map(projects.map(p => [p.id, p]))
    const branches = new Map(organizationBranches(store).map(b => [b.id, b]))

    const allRows: AttendanceReportRow[] = organizationAttendance(store).flatMap(att => {
      const assign = assignments.get(att.assignmentId)
      if (!assign) return []
      const act = activities.get(assign.activityId)
      const projId = act?.projectId ?? 'general'
      const projName = act?.projectId ? projectMap.get(act.projectId)?.name ?? act.projectId : 'General outreach'
      return [{
        id: att.id,
        date: att.date,
        volunteerId: assign.volunteerId,
        volunteerName: names.get(assign.volunteerId) ?? assign.volunteerId,
        projectId: projId,
        projectName: projName,
        activityTitle: act?.title ?? assign.activityId,
        branchName: branches.get(assign.branchId)?.name ?? assign.branchId,
        attendance: att.attendance,
        verification: att.verification,
      }]
    })

    const fProject = filters.projectId ?? ''
    const fVol = filters.volunteerId ?? ''
    const fStart = filters.startDate ?? ''
    const fEnd = filters.endDate ?? ''
    const rows = allRows
      .filter(r => {
        if (fProject && r.projectId !== fProject) return false
        if (fVol && r.volunteerId !== fVol) return false
        if (fStart && r.date < fStart) return false
        if (fEnd && r.date > fEnd) return false
        return true
      })
      .sort((a, b) => b.date.localeCompare(a.date))

    const totals = {
      total: rows.length,
      present: rows.filter(r => r.attendance === 'PRESENT').length,
      absent: rows.filter(r => r.attendance === 'ABSENT').length,
      late: rows.filter(r => r.attendance === 'LATE').length,
      excused: rows.filter(r => r.attendance === 'EXCUSED').length,
      verified: rows.filter(r => r.verification === 'VERIFIED').length,
      pending: rows.filter(r => r.verification === 'PENDING').length,
      rejected: rows.filter(r => r.verification === 'REJECTED').length,
    }

    const volunteerOptions = Array.from(new Map(allRows.map(r => [r.volunteerId, r.volunteerName])).entries()).map(
      ([id, name]) => ({ id, name }),
    )
    const projectOptions = projects.map(p => ({ id: p.id, name: p.name }))

    return mapAttendanceReports(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        timezone: 'Africa/Addis_Ababa',
        projectOptions,
        volunteerOptions,
        filters: { projectId: fProject, volunteerId: fVol, startDate: fStart, endDate: fEnd },
        totals,
        rows,
      },
      identity,
    )
  },
}
