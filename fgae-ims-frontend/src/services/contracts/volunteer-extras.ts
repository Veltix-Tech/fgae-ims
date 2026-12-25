import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

// Matches origin/Dev volunteerAllowance.routes.ts (VOLUNTEER_ALLOWANCE_REQUEST)
export function canAccessMyAllowances(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === identity.id))
  )
}

// Matches origin/Dev volunteerProjectRequests.routes.ts (VOLUNTEER_READ / VOLUNTEER_ASSIGN_TO_PROJECT)
export function canReadVolunteerProfilesOrRequests(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g =>
        ['AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'FIELD_SUPERVISOR', 'HR'].includes(g.role),
      ))
  )
}

export function canDecideProjectRequests(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) || identity.grants.some(g => g.role === 'FIELD_SUPERVISOR'))
  )
}

// 1. VOL-ALLOW-01 types
export interface EligibleAllowanceAssignment {
  id: string
  projectName: string
  branchName: string
  branchCode: string
  startDate: string
  endDate: string | null
  status: string
}

export interface MyAllowanceReview {
  reviewerName: string
  stage: 'FIELD_SUPERVISOR' | 'FINANCE'
  action: 'FORWARDED' | 'REJECTED' | 'APPROVED'
  reason: string | null
  createdAt: string
}

export interface MyAllowanceRecord {
  id: string
  volunteerAssignmentId: string
  projectName: string
  branchName: string
  amount: number
  currency: string
  reason: string
  status: string
  submittedAt: string
  updatedAt: string
  reviews: MyAllowanceReview[]
}

export interface MyAllowancesSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  assignments: EligibleAllowanceAssignment[]
  requests: MyAllowanceRecord[]
}

export interface SubmitMyAllowanceInput {
  volunteerAssignmentId: string
  amount: number
  currency: string
  reason: string
  idempotencyKey: string
}

// 2. VOL-PROJ-01 types
export const projectRequestStatuses = ['PENDING', 'APPROVED', 'REJECTED'] as const
export type ProjectRequestStatus = typeof projectRequestStatuses[number]

export interface ProjectRequestRecord {
  id: string
  volunteerId: string
  volunteerName: string
  volunteerEmail: string
  projectId: string
  projectName: string
  departmentName: string
  status: ProjectRequestStatus
  requestedAt: string
  reviewedAt: string | null
  reviewedByName: string | null
  rejectionReason: string | null
}

export interface ProjectRequestOptions {
  branches: { id: string; name: string }[]
  facilities: { id: string; branchId: string; name: string }[]
  supervisors: { id: string; name: string }[]
}

export interface ProjectRequestsSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  canDecide: boolean
  options: ProjectRequestOptions
  requests: ProjectRequestRecord[]
}

export interface ApproveProjectRequestInput {
  id: string
  branchId: string
  healthFacilityId?: string
  supervisorId: string
  startDate: string
  endDate?: string
  idempotencyKey: string
}

export interface RejectProjectRequestInput {
  id: string
  rejectionReason: string
  idempotencyKey: string
}

// 3. VOL-PROF-01 types
export interface VolunteerProfileAssignment {
  id: string
  projectName: string
  branchName: string
  startDate: string
  endDate: string | null
  status: string
}

export interface VolunteerProfileRecord {
  id: string
  fullName: string
  email: string
  phone: string
  departmentId: string
  departmentName: string
  preferredProjectId: string | null
  preferredProjectName: string | null
  skills: string[]
  status: string
  activeAssignmentCount: number
  assignments: VolunteerProfileAssignment[]
}

export interface VolunteerProfilesFilters {
  search?: string
  departmentId?: string
  projectId?: string
  unassignedOnly?: boolean
}

export interface VolunteerProfilesSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  departments: { id: string; name: string }[]
  projects: { id: string; name: string }[]
  profiles: VolunteerProfileRecord[]
}

export function validateMyAllowanceInput(input: {
  volunteerAssignmentId: string
  amount: string
  currency: string
  reason: string
}): string | null {
  if (!input.volunteerAssignmentId.trim()) return 'errAssignment'
  const num = Number(input.amount)
  if (!Number.isFinite(num) || num <= 0) return 'errAmount'
  const cur = input.currency.trim().toUpperCase()
  if (cur.length !== 3) return 'errCurrency'
  const reason = input.reason.trim()
  if (reason.length < 5 || reason.length > 1000) return 'errReason'
  return null
}

export function validateApproveProjectRequest(input: {
  branchId: string
  supervisorId: string
  startDate: string
  endDate: string
}): string | null {
  if (!input.branchId.trim()) return 'errBranch'
  if (!input.supervisorId.trim()) return 'errSupervisor'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return 'errStartDate'
  if (input.endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate) || input.endDate < input.startDate)) {
    return 'errEndDate'
  }
  return null
}

export function validateRejectProjectRequest(reason: string): string | null {
  const trimmed = reason.trim()
  if (!trimmed || trimmed.length > 2000) return 'errRejectReason'
  return null
}

function asObj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new AreaError('INVALID_RESPONSE')
  return v as Record<string, unknown>
}

function asList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    for (const k of ['items', 'requests', 'profiles', 'records', 'assignments']) {
      if (Array.isArray(o[k])) return o[k] as unknown[]
    }
  }
  return []
}

export function mapMyAllowancesDto(
  assignmentsRaw: unknown,
  requestsRaw: unknown,
  identity: Identity,
): MyAllowancesSnapshot {
  const assignments: EligibleAllowanceAssignment[] = asList(assignmentsRaw).map(item => {
    const o = asObj(item)
    const proj = o.project && typeof o.project === 'object' ? (o.project as Record<string, unknown>) : {}
    const br = o.branch && typeof o.branch === 'object' ? (o.branch as Record<string, unknown>) : {}
    return {
      id: String(o.id ?? ''),
      projectName: String(proj.name ?? o.projectName ?? '—'),
      branchName: String(br.name ?? o.branchName ?? '—'),
      branchCode: String(br.code ?? o.branchCode ?? ''),
      startDate: String(o.startDate ?? '').slice(0, 10),
      endDate: o.endDate ? String(o.endDate).slice(0, 10) : null,
      status: String(o.status ?? 'ACTIVE'),
    }
  }).filter(a => a.id)

  const requests: MyAllowanceRecord[] = asList(requestsRaw).map(item => {
    const o = asObj(item)
    const va = o.volunteerAssignment && typeof o.volunteerAssignment === 'object' ? (o.volunteerAssignment as Record<string, unknown>) : {}
    const proj = va.project && typeof va.project === 'object' ? (va.project as Record<string, unknown>) : {}
    const br = va.branch && typeof va.branch === 'object' ? (va.branch as Record<string, unknown>) : {}
    const revs = Array.isArray(o.reviews) ? o.reviews : []
    return {
      id: String(o.id ?? ''),
      volunteerAssignmentId: String(o.volunteerAssignmentId ?? va.id ?? ''),
      projectName: String(proj.name ?? o.projectName ?? '—'),
      branchName: String(br.name ?? o.branchName ?? '—'),
      amount: Number(o.amount ?? 0) || 0,
      currency: String(o.currency ?? 'ETB').toUpperCase(),
      reason: String(o.reason ?? ''),
      status: String(o.status ?? 'SUBMITTED'),
      submittedAt: String(o.submittedAt ?? new Date().toISOString()),
      updatedAt: String(o.updatedAt ?? o.submittedAt ?? new Date().toISOString()),
      reviews: revs.map((r): MyAllowanceReview => {
        const ro = asObj(r)
        const reviewer = ro.reviewer && typeof ro.reviewer === 'object' ? (ro.reviewer as Record<string, unknown>) : {}
        const person = reviewer.person && typeof reviewer.person === 'object' ? (reviewer.person as Record<string, unknown>) : {}
        const fullName = `${String(person.firstName ?? '')} ${String(person.lastName ?? '')}`.trim()
        return {
          reviewerName: fullName || String(ro.reviewerName ?? ro.reviewerId ?? '—'),
          stage: ro.stage === 'FINANCE' ? 'FINANCE' : 'FIELD_SUPERVISOR',
          action: ro.action === 'APPROVED' ? 'APPROVED' : ro.action === 'REJECTED' ? 'REJECTED' : 'FORWARDED',
          reason: ro.reason ? String(ro.reason) : null,
          createdAt: String(ro.createdAt ?? new Date().toISOString()),
        }
      }),
    }
  }).filter(r => r.id)

  return {
    identity,
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    assignments,
    requests,
  }
}

export function mapProjectRequestsDto(raw: unknown, identity: Identity): ProjectRequestsSnapshot {
  const requests: ProjectRequestRecord[] = asList(raw).map(item => {
    const o = asObj(item)
    const st = String(o.status ?? 'PENDING')
    const status: ProjectRequestStatus = (projectRequestStatuses as readonly string[]).includes(st) ? (st as ProjectRequestStatus) : 'PENDING'
    const project = o.project && typeof o.project === 'object' ? (o.project as Record<string, unknown>) : {}
    const vol = o.volunteer && typeof o.volunteer === 'object' ? (o.volunteer as Record<string, unknown>) : {}
    return {
      id: String(o.id ?? ''),
      volunteerId: String(o.volunteerId ?? vol.id ?? ''),
      volunteerName: String(o.volunteerName ?? vol.fullName ?? '—'),
      volunteerEmail: String(o.volunteerEmail ?? vol.email ?? '—'),
      projectId: String(o.projectId ?? project.id ?? ''),
      projectName: String(o.projectName ?? project.name ?? '—'),
      departmentName: String(o.departmentName ?? '—'),
      status,
      requestedAt: String(o.requestedAt ?? new Date().toISOString()),
      reviewedAt: o.reviewedAt ? String(o.reviewedAt) : null,
      reviewedByName: o.reviewedByName ? String(o.reviewedByName) : null,
      rejectionReason: o.rejectionReason ? String(o.rejectionReason) : null,
    }
  }).filter(r => r.id)

  return {
    identity,
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    canDecide: canDecideProjectRequests(identity),
    options: { branches: [], facilities: [], supervisors: [] },
    requests,
  }
}

export function mapVolunteerProfilesDto(raw: unknown, identity: Identity): VolunteerProfilesSnapshot {
  const profiles: VolunteerProfileRecord[] = asList(raw).map(item => {
    const o = asObj(item)
    const assigns = Array.isArray(o.assignments) ? o.assignments : []
    const mappedAssigns: VolunteerProfileAssignment[] = assigns.map(a => {
      const ao = asObj(a)
      const proj = ao.project && typeof ao.project === 'object' ? (ao.project as Record<string, unknown>) : {}
      const br = ao.branch && typeof ao.branch === 'object' ? (ao.branch as Record<string, unknown>) : {}
      return {
        id: String(ao.id ?? ''),
        projectName: String(proj.name ?? ao.projectName ?? '—'),
        branchName: String(br.name ?? ao.branchName ?? '—'),
        startDate: String(ao.startDate ?? '').slice(0, 10),
        endDate: ao.endDate ? String(ao.endDate).slice(0, 10) : null,
        status: String(ao.status ?? 'ACTIVE'),
      }
    })
    const activeCount = typeof o.activeAssignmentCount === 'number'
      ? o.activeAssignmentCount
      : mappedAssigns.filter(a => a.status === 'ACTIVE').length
    return {
      id: String(o.id ?? ''),
      fullName: String(o.fullName ?? o.name ?? '—'),
      email: String(o.email ?? '—'),
      phone: String(o.phone ?? '—'),
      departmentId: String(o.departmentId ?? ''),
      departmentName: String(o.departmentName ?? '—'),
      preferredProjectId: o.preferredProjectId ? String(o.preferredProjectId) : null,
      preferredProjectName: o.preferredProjectName ? String(o.preferredProjectName) : null,
      skills: Array.isArray(o.skills) ? o.skills.map(String) : [],
      status: String(o.status ?? 'ACTIVE'),
      activeAssignmentCount: activeCount,
      assignments: mappedAssigns,
    }
  }).filter(p => p.id)

  const departments = [...new Map(profiles.filter(p => p.departmentId).map(p => [p.departmentId, { id: p.departmentId, name: p.departmentName }])).values()]
  const projects = [...new Map(profiles.filter(p => p.preferredProjectId).map(p => [p.preferredProjectId!, { id: p.preferredProjectId!, name: p.preferredProjectName ?? p.preferredProjectId! }])).values()]

  return {
    identity,
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    departments,
    projects,
    profiles,
  }
}

export interface VolunteerExtrasService {
  loadMyAllowances(signal?: AbortSignal): Promise<MyAllowancesSnapshot>
  submitMyAllowance(input: SubmitMyAllowanceInput, signal?: AbortSignal): Promise<{ id: string; replayed: boolean }>
  loadProjectRequests(status?: ProjectRequestStatus | '', signal?: AbortSignal): Promise<ProjectRequestsSnapshot>
  approveProjectRequest(input: ApproveProjectRequestInput, signal?: AbortSignal): Promise<{ id: string; status: 'APPROVED' }>
  rejectProjectRequest(input: RejectProjectRequestInput, signal?: AbortSignal): Promise<{ id: string; status: 'REJECTED' }>
  loadProfiles(filters?: VolunteerProfilesFilters, signal?: AbortSignal): Promise<VolunteerProfilesSnapshot>
}
