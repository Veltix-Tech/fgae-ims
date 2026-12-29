import { authService } from './auth'
import { accounts } from './identities'
import { readApplication } from './application'
import { readRegisteredIdentities, readVolunteerMaintenance, readVolunteerSeed } from './credentials'
import {
  organizationActivities,
  organizationAllowances,
  organizationAreas,
  organizationAssignments,
  organizationAttendance,
  organizationBranches,
  organizationBudgets,
  organizationFacilities,
  organizationMemberships,
  organizationPayments,
  organizationPersonnel,
  organizationProjects,
  readOrganization,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { canReadPersonnel, canReadPersonnelBranch } from '../services/contracts/personnel'
import { canReadVolunteers, canReadVolunteerBranch } from '../services/contracts/volunteers'
import { canReview, canReviewBranch } from '../services/contracts/review'
import { canReadMembershipReviews, canReviewMembershipBranch } from '../services/contracts/membership-reviews'
import { canReadAssignments, canReadAssignmentRecord } from '../services/contracts/assignments'
import { canReadAttendance, canReadAttendanceRecord } from '../services/contracts/attendance'
import { canReadAllowances, canReadAllowanceRecord, canSeeAllowanceAmounts } from '../services/contracts/allowances'
import { canReadBudgets, canReadBudgetRecord } from '../services/contracts/budgets'
import { canReadPayouts, canReadPayoutRecord } from '../services/contracts/payouts'
import { canReadPayments, canReadPaymentRecord } from '../services/contracts/payments'
import {
  canReadReports,
  mapReports,
  normalizeReportFilters,
  type ReportBudgetRow,
  type ReportRow,
  type ReportService,
} from '../services/contracts/reports'

function inDateRange(isoOrDate: string, from: string, to: string): boolean {
  const day = isoOrDate.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return true
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

export const reportService: ReportService = {
  async load(rawFilters, signal) {
    signal?.throwIfAborted()
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadReports(identity)) throw new AreaError('FORBIDDEN')
    signal?.throwIfAborted()

    const filters = normalizeReportFilters(rawFilters)
    const store = readOrganization()
    const areas = organizationAreas(store)
    const branches = organizationBranches(store)
    const facilities = organizationFacilities(store)
    const projects = organizationProjects(store)
    const activities = organizationActivities(store)

    const areaMap = new Map(areas.map(a => [a.id, a]))
    const branchMap = new Map(branches.map(b => [b.id, b]))
    const projectMap = new Map(projects.map(p => [p.id, p]))
    const activityMap = new Map(activities.map(a => [a.id, a]))

    const matchScope = (item: {
      areaId?: string | null
      branchId?: string | null
      facilityId?: string | null
      projectId?: string | null
      date: string
      status: string
    }) => {
      if (!inDateRange(item.date, filters.from, filters.to)) return false
      if (filters.area && item.areaId !== filters.area) return false
      if (filters.branch && item.branchId !== filters.branch) return false
      if (filters.facility && item.facilityId !== filters.facility) return false
      if (filters.project && item.projectId !== filters.project) return false
      if (filters.status && item.status !== filters.status) return false
      return true
    }

    const rows: ReportRow[] = []
    const optionAreas = new Map<string, string>()
    const optionBranches = new Map<string, string>()
    const optionFacilities = new Map<string, string>()
    const optionProjects = new Map<string, string>()

    const track = (areaId?: string | null, branchId?: string | null, facilityId?: string | null, projectId?: string | null) => {
      if (areaId) optionAreas.set(areaId, areaMap.get(areaId)?.name ?? areaId)
      if (branchId) optionBranches.set(branchId, branchMap.get(branchId)?.name ?? branchId)
      if (facilityId) optionFacilities.set(facilityId, facilities.find(f => f.id === facilityId)?.name ?? facilityId)
      if (projectId) optionProjects.set(projectId, projectMap.get(projectId)?.name ?? projectId)
    }

    // 1. Volunteers
    let activeVolunteers: number | null = null
    if (canReadVolunteers(identity)) {
      activeVolunteers = 0
      const identities = new Map([...accounts, ...readRegisteredIdentities()].map(i => [i.id, i]))
      for (const person of identities.values()) {
        const app = readApplication(person)
        if (!app || app.status !== 'APPROVED') continue
        const seed = readVolunteerSeed(person.id)
        const old = readVolunteerMaintenance(person.id)
        const branchId = old?.branchId ?? seed?.branchId ?? app.fields.branchId
        const branch = branchMap.get(branchId)
        if (!branch || !canReadVolunteerBranch(identity, branch)) continue
        const state = old?.state ?? 'ACTIVE'
        const date = (old?.updatedAt ?? seed?.createdAt ?? app.updatedAt).slice(0, 10)
        track(branch.areaId, branch.id, null, null)
        if (!matchScope({ areaId: branch.areaId, branchId: branch.id, date, status: state })) continue
        if (state === 'ACTIVE') activeVolunteers++
        rows.push({
          id: `vol:${person.id}`,
          module: 'VOLUNTEERS',
          title: old?.name ?? seed?.fields.fullName ?? app.fields.fullName,
          scopeLabel: branch.name,
          date,
          status: state,
          amountMinor: null,
          currency: null,
          href: `/volunteers/${encodeURIComponent(person.id)}`,
        })
      }
    }

    // 2. Pending volunteer applications & membership reviews
    let applicationsAwaitingReview: number | null = null
    if (canReview(identity) || canReadMembershipReviews(identity)) {
      applicationsAwaitingReview = 0
      if (canReview(identity)) {
        const identities = new Map([...accounts, ...readRegisteredIdentities()].map(i => [i.id, i]))
        for (const person of identities.values()) {
          const app = readApplication(person)
          if (!app) continue
          const branch = branchMap.get(app.fields.branchId)
          if (!branch || !canReviewBranch(identity, branch)) continue
          const date = app.updatedAt.slice(0, 10)
          track(branch.areaId, branch.id, null, null)
          if (!matchScope({ areaId: branch.areaId, branchId: branch.id, date, status: app.status })) continue
          if (app.status === 'PENDING') applicationsAwaitingReview++
          rows.push({
            id: `app:${app.id}`,
            module: 'APPLICATIONS',
            title: app.fields.fullName,
            scopeLabel: branch.name,
            date,
            status: app.status,
            amountMinor: null,
            currency: null,
            href: `/applications/${encodeURIComponent(app.id)}`,
          })
        }
      }
      if (canReadMembershipReviews(identity)) {
        for (const m of organizationMemberships(store)) {
          if (!m.review) continue
          const branch = m.branchId ? branchMap.get(m.branchId) : null
          if (!branch || !canReviewMembershipBranch(identity, branch)) continue
          const date = m.updatedAt.slice(0, 10)
          track(branch.areaId, branch.id, null, null)
          if (!matchScope({ areaId: branch.areaId, branchId: branch.id, date, status: m.review })) continue
          if (m.review === 'PENDING') applicationsAwaitingReview++
          rows.push({
            id: `mem:${m.id}`,
            module: 'MEMBERSHIPS',
            title: m.ownerName,
            scopeLabel: branch.name,
            date,
            status: m.review,
            amountMinor: null,
            currency: null,
            href: `/membership-reviews/${encodeURIComponent(m.id)}`,
          })
        }
      }
    }

    // 3. Assignments
    const assignments = organizationAssignments(store)
    const assignmentMap = new Map(assignments.map(a => [a.id, a]))
    let activeAssignments: number | null = null
    if (canReadAssignments(identity)) {
      activeAssignments = 0
      for (const a of assignments) {
        const act = activityMap.get(a.activityId)
        const proj = act?.projectId ? projectMap.get(act.projectId) : null
        if (!canReadAssignmentRecord(identity, {
          volunteerId: a.volunteerId,
          supervisorId: a.supervisorId,
          historicalSupervisorIds: a.historicalSupervisorIds,
          areaId: a.areaId,
          branchId: a.branchId,
          projectId: proj?.id ?? null,
        })) continue
        const date = a.startDate.slice(0, 10)
        track(a.areaId, a.branchId, a.facilityId, proj?.id ?? null)
        if (!matchScope({ areaId: a.areaId, branchId: a.branchId, facilityId: a.facilityId, projectId: proj?.id ?? null, date, status: a.state })) continue
        if (a.state === 'ACTIVE') activeAssignments++
        rows.push({
          id: `assign:${a.id}`,
          module: 'ASSIGNMENTS',
          title: act?.title ?? a.id,
          scopeLabel: branchMap.get(a.branchId)?.name ?? a.branchId,
          date,
          status: a.state,
          amountMinor: null,
          currency: null,
          href: `/assignments/${encodeURIComponent(a.id)}`,
        })
      }
    }

    // 4. Attendance & exact approval rate denominator
    let attendancePending: number | null = null
    let attendanceVerified: number | null = null
    let attendanceRejected: number | null = null
    let attendanceTotal: number | null = null
    let attendanceApprovalRate: number | null = null
    if (canReadAttendance(identity)) {
      attendancePending = 0
      attendanceVerified = 0
      attendanceRejected = 0
      attendanceTotal = 0
      for (const t of organizationAttendance(store)) {
        const a = assignmentMap.get(t.assignmentId)
        if (!a) continue
        const act = activityMap.get(a.activityId)
        const projectId = act?.projectId ?? null
        if (!canReadAttendanceRecord(identity, {
          volunteerId: a.volunteerId,
          assignmentSupervisorId: t.assignedSupervisorId,
          reviewedById: t.reviewedById,
          historicalSupervisorIds: a.historicalSupervisorIds,
          areaId: a.areaId,
          branchId: a.branchId,
          projectId,
        })) continue
        const date = t.date.slice(0, 10)
        track(a.areaId, a.branchId, a.facilityId, projectId)
        if (!matchScope({ areaId: a.areaId, branchId: a.branchId, facilityId: a.facilityId, projectId, date, status: t.verification })) continue
        attendanceTotal++
        if (t.verification === 'PENDING') attendancePending++
        else if (t.verification === 'VERIFIED') attendanceVerified++
        else if (t.verification === 'REJECTED') attendanceRejected++
        rows.push({
          id: `att:${t.id}`,
          module: 'ATTENDANCE',
          title: act?.title ?? t.id,
          scopeLabel: branchMap.get(a.branchId)?.name ?? a.branchId,
          date,
          status: t.verification,
          amountMinor: null,
          currency: null,
          href: `/attendance/${encodeURIComponent(t.id)}`,
        })
      }
      attendanceApprovalRate = attendanceTotal > 0 ? Math.round((attendanceVerified / attendanceTotal) * 1000) / 10 : null
    }

    // 5. Personnel (HR & Super Admin)
    if (canReadPersonnel(identity)) {
      for (const p of organizationPersonnel(store)) {
        const branch = branchMap.get(p.branchId)
        if (!branch || !canReadPersonnelBranch(identity, branch)) continue
        const date = p.updatedAt.slice(0, 10)
        track(branch.areaId, branch.id, null, null)
        if (!matchScope({ areaId: branch.areaId, branchId: branch.id, date, status: p.employment })) continue
        rows.push({
          id: `pers:${p.id}`,
          module: 'PERSONNEL',
          title: p.name,
          scopeLabel: branch.name,
          date,
          status: p.employment,
          amountMinor: null,
          currency: null,
          href: `/personnel/${encodeURIComponent(p.id)}`,
        })
      }
    }

    // 6. Allowances (pending count) & Payouts (confirmed ETB)
    let pendingAllowances: number | null = null
    if (canReadAllowances(identity)) {
      pendingAllowances = 0
      const showMoney = canSeeAllowanceAmounts(identity)
      for (const al of organizationAllowances(store)) {
        if (!canReadAllowanceRecord(identity, al)) continue
        const date = al.updatedAt.slice(0, 10)
        track(al.areaId, al.branchId, null, al.projectId)
        if (!matchScope({ areaId: al.areaId, branchId: al.branchId, projectId: al.projectId, date, status: al.state })) continue
        if (['DRAFT', 'SUBMITTED', 'VERIFIED', 'RETURNED'].includes(al.state)) pendingAllowances++
        rows.push({
          id: `allow:${al.id}`,
          module: 'ALLOWANCES',
          title: al.title,
          scopeLabel: branchMap.get(al.branchId)?.name ?? al.branchId,
          date,
          status: al.state,
          amountMinor: showMoney ? al.amountMinor : null,
          currency: showMoney ? 'ETB' : null,
          href: `/allowances/${encodeURIComponent(al.id)}`,
        })
      }
    }

    let confirmedPayoutsMinor: number | null = null
    if (canReadPayouts(identity)) {
      confirmedPayoutsMinor = 0
      for (const al of organizationAllowances(store)) {
        if (!['APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(al.state)) continue
        if (!canReadPayoutRecord(identity, al)) continue
        const date = al.updatedAt.slice(0, 10)
        track(al.areaId, al.branchId, null, al.projectId)
        if (!matchScope({ areaId: al.areaId, branchId: al.branchId, projectId: al.projectId, date, status: al.state })) continue
        if (al.state === 'PAID') confirmedPayoutsMinor += al.amountMinor
        rows.push({
          id: `payout:${al.id}`,
          module: 'PAYOUTS',
          title: al.title,
          scopeLabel: branchMap.get(al.branchId)?.name ?? al.branchId,
          date,
          status: al.state,
          amountMinor: al.amountMinor,
          currency: 'ETB',
          href: `/payouts/${encodeURIComponent(al.id)}`,
        })
      }
    }

    // 7. Collections / Payments (confirmed ETB)
    let confirmedCollectionsMinor: number | null = null
    if (canReadPayments(identity)) {
      confirmedCollectionsMinor = 0
      for (const pay of organizationPayments(store)) {
        if (!canReadPaymentRecord(identity, pay)) continue
        const date = pay.updatedAt.slice(0, 10)
        track(pay.areaId, pay.branchId, null, pay.projectId)
        if (!matchScope({ areaId: pay.areaId, branchId: pay.branchId, projectId: pay.projectId, date, status: pay.state })) continue
        if (pay.state === 'SUCCESSFUL') confirmedCollectionsMinor += pay.amountMinor
        rows.push({
          id: `pay:${pay.id}`,
          module: 'PAYMENTS',
          title: pay.title,
          scopeLabel: branchMap.get(pay.branchId)?.name ?? pay.branchId,
          date,
          status: pay.state,
          amountMinor: pay.amountMinor,
          currency: 'ETB',
          href: `/payments/${encodeURIComponent(pay.id)}`,
        })
      }
    }

    // 8. Budget availability verbatim from service records (never re-derived!)
    const budgets: ReportBudgetRow[] = []
    if (canReadBudgets(identity)) {
      for (const b of organizationBudgets(store)) {
        if (!canReadBudgetRecord(identity, b)) continue
        track(b.areaId, b.branchId, null, b.projectId)
        if (filters.area && b.areaId !== filters.area) continue
        if (filters.branch && b.branchId !== filters.branch) continue
        if (filters.project && b.projectId !== filters.project) continue
        if (filters.status && b.status !== filters.status) continue
        budgets.push({
          id: b.id,
          code: b.code,
          title: b.title,
          projectName: projectMap.get(b.projectId)?.name ?? b.projectId,
          branchName: branchMap.get(b.branchId)?.name ?? b.branchId,
          status: b.status,
          allocatedMinor: b.allocatedMinor,
          committedMinor: b.committedMinor,
          availableMinor: b.availableMinor,
          href: `/budgets/${encodeURIComponent(b.id)}`,
        })
      }
    }

    rows.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
    const toOptions = (m: Map<string, string>) =>
      [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))

    return mapReports(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        timezone: 'Africa/Addis_Ababa',
        currency: 'ETB',
        filters,
        options: {
          areas: toOptions(optionAreas),
          branches: toOptions(optionBranches),
          facilities: toOptions(optionFacilities),
          projects: toOptions(optionProjects),
        },
        metrics: {
          activeVolunteers,
          applicationsAwaitingReview,
          activeAssignments,
          attendancePending,
          attendanceVerified,
          attendanceRejected,
          attendanceTotal,
          attendanceApprovalRate,
          pendingAllowances,
          confirmedCollectionsMinor,
          confirmedPayoutsMinor,
        },
        budgets,
        rows,
      },
      identity,
    )
  },
}
