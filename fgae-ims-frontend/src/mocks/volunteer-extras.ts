import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationActivities,
  organizationAreas,
  organizationAssignments,
  organizationBranches,
  organizationFacilities,
  organizationProjects,
  readOrganization,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import {
  canAccessMyAllowances,
  canDecideProjectRequests,
  canReadVolunteerProfilesOrRequests,
  validateApproveProjectRequest,
  validateMyAllowanceInput,
  validateRejectProjectRequest,
  type MyAllowanceRecord,
  type ProjectRequestRecord,
  type VolunteerExtrasService,
  type VolunteerProfileRecord,
} from '../services/contracts/volunteer-extras'

const STORAGE_KEY = 'fgae.synthetic.volunteer-extras.v1'

interface StoredExtras {
  myAllowances: MyAllowanceRecord[]
  projectRequests: ProjectRequestRecord[]
  receipts: Record<string, { actor: string; payload: string; id: string }>
}

function seedExtras(): StoredExtras {
  return {
    myAllowances: [
      {
        id: 'synthetic-my-allow-1',
        volunteerAssignmentId: 'assignment-1',
        projectName: 'Demo community outreach project',
        branchName: 'Demo branch A',
        amount: 350,
        currency: 'ETB',
        reason: 'Transport and outreach support for community awareness visit.',
        status: 'FORWARDED_TO_FINANCE',
        submittedAt: '2026-11-18T09:15:00Z',
        updatedAt: '2026-11-19T14:20:00Z',
        reviews: [
          {
            reviewerName: 'Demo 6',
            stage: 'FIELD_SUPERVISOR',
            action: 'FORWARDED',
            reason: 'Confirmed field attendance register and forwarded to finance.',
            createdAt: '2026-11-19T14:20:00Z',
          },
        ],
      },
      {
        id: 'synthetic-my-allow-2',
        volunteerAssignmentId: 'assignment-1',
        projectName: 'Demo community outreach project',
        branchName: 'Demo branch A',
        amount: 200,
        currency: 'ETB',
        reason: 'Per-diem allowance for youth peer orientation workshop.',
        status: 'FINANCE_APPROVED',
        submittedAt: '2026-11-10T08:00:00Z',
        updatedAt: '2026-11-12T16:10:00Z',
        reviews: [
          {
            reviewerName: 'Demo 6',
            stage: 'FIELD_SUPERVISOR',
            action: 'FORWARDED',
            reason: null,
            createdAt: '2026-11-11T09:00:00Z',
          },
          {
            reviewerName: 'Demo 7',
            stage: 'FINANCE',
            action: 'APPROVED',
            reason: 'Budget confirmed and approved for payout.',
            createdAt: '2026-11-12T16:10:00Z',
          },
        ],
      },
    ],
    projectRequests: [
      {
        id: 'synthetic-proj-req-1',
        volunteerId: 'fictional-person-7',
        volunteerName: 'Demo 8',
        volunteerEmail: 'volunteer@example.test',
        projectId: 'fictional-project-a',
        projectName: 'Demo community outreach project',
        departmentName: 'Community Outreach',
        status: 'PENDING',
        requestedAt: '2026-12-20T09:30:00Z',
        reviewedAt: null,
        reviewedByName: null,
        rejectionReason: null,
      },
      {
        id: 'synthetic-proj-req-2',
        volunteerId: 'fictional-vol-unassigned-1',
        volunteerName: 'Selam Bekele',
        volunteerEmail: 'selam.volunteer@example.test',
        projectId: 'fictional-project-a',
        projectName: 'Demo community outreach project',
        departmentName: 'Youth Health',
        status: 'PENDING',
        requestedAt: '2026-12-21T11:00:00Z',
        reviewedAt: null,
        reviewedByName: null,
        rejectionReason: null,
      },
      {
        id: 'synthetic-proj-req-3',
        volunteerId: 'fictional-person-7',
        volunteerName: 'Demo 8',
        volunteerEmail: 'volunteer@example.test',
        projectId: 'fictional-project-b',
        projectName: 'Outside project',
        departmentName: 'Community Outreach',
        status: 'APPROVED',
        requestedAt: '2026-11-05T08:00:00Z',
        reviewedAt: '2026-11-07T10:15:00Z',
        reviewedByName: 'Demo 6',
        rejectionReason: null,
      },
    ],
    receipts: {},
  }
}

function readExtras(): StoredExtras {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedExtras()
    const parsed = JSON.parse(raw) as Partial<StoredExtras>
    return {
      myAllowances: Array.isArray(parsed.myAllowances) ? parsed.myAllowances : seedExtras().myAllowances,
      projectRequests: Array.isArray(parsed.projectRequests) ? parsed.projectRequests : seedExtras().projectRequests,
      receipts: parsed.receipts && typeof parsed.receipts === 'object' ? parsed.receipts : {},
    }
  } catch {
    return seedExtras()
  }
}

function writeExtras(next: StoredExtras) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
}

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const f of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(f.email) ?? f
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

async function guardMyAllowances(signal?: AbortSignal): Promise<Identity> {
  const id = await authService.restore(signal)
  if (!id) throw new AreaError('SESSION_EXPIRED')
  if (!canAccessMyAllowances(id)) throw new AreaError('FORBIDDEN')
  return id
}

async function guardProfiles(signal?: AbortSignal): Promise<Identity> {
  const id = await authService.restore(signal)
  if (!id) throw new AreaError('SESSION_EXPIRED')
  if (!canReadVolunteerProfilesOrRequests(id)) throw new AreaError('FORBIDDEN')
  return id
}

function assignmentProjectName(
  activityId: string,
  activities: Map<string, { title: string; projectId: string | null }>,
  projects: Map<string, { name: string }>,
): string {
  const activity = activities.get(activityId)
  if (!activity) return activityId
  if (activity.projectId) return projects.get(activity.projectId)?.name ?? activity.title
  return activity.title
}

export const volunteerExtrasService: VolunteerExtrasService = {
  async loadMyAllowances(signal) {
    const identity = await guardMyAllowances(signal)
    const store = readOrganization()
    const branches = new Map(organizationBranches(store).map(b => [b.id, b]))
    const projects = new Map(organizationProjects(store).map(p => [p.id, p]))
    const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
    const assignments = organizationAssignments(store)
      .filter(a => a.state === 'ACTIVE')
      .filter(a => a.volunteerId === identity.id || identity.grants.some(g => g.role === 'SUPER_ADMIN'))
      .map(a => ({
        id: a.id,
        projectName: assignmentProjectName(a.activityId, activities, projects),
        branchName: branches.get(a.branchId)?.name ?? a.branchId,
        branchCode: branches.get(a.branchId)?.code ?? 'BR',
        startDate: a.startDate,
        endDate: a.endDate || null,
        status: a.state,
      }))
    const extras = readExtras()
    return {
      identity,
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      assignments,
      requests: extras.myAllowances.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    }
  },

  async submitMyAllowance(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardMyAllowances(signal)
      const err = validateMyAllowanceInput({
        volunteerAssignmentId: input.volunteerAssignmentId,
        amount: String(input.amount),
        currency: input.currency,
        reason: input.reason,
      })
      if (err || !input.idempotencyKey) throw new AreaError('VALIDATION')
      const extras = readExtras()
      const payload = JSON.stringify({
        kind: 'my-allowance-submit',
        volunteerAssignmentId: input.volunteerAssignmentId,
        amount: input.amount,
        currency: input.currency.toUpperCase(),
        reason: input.reason.trim(),
      })
      const existing = extras.receipts[input.idempotencyKey]
      if (existing) {
        if (existing.actor !== identity.id || existing.payload !== payload) throw new AreaError('CONFLICT')
        return { id: existing.id, replayed: true }
      }
      const store = readOrganization()
      const assignment = organizationAssignments(store).find(a => a.id === input.volunteerAssignmentId && a.state === 'ACTIVE')
      if (!assignment) throw new AreaError('VALIDATION')
      const projects = new Map(organizationProjects(store).map(p => [p.id, p]))
      const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
      const branches = new Map(organizationBranches(store).map(b => [b.id, b]))
      const now = new Date().toISOString()
      const id = `synthetic-my-allow-${crypto.randomUUID()}`
      const record: MyAllowanceRecord = {
        id,
        volunteerAssignmentId: assignment.id,
        projectName: assignmentProjectName(assignment.activityId, activities, projects),
        branchName: branches.get(assignment.branchId)?.name ?? assignment.branchId,
        amount: input.amount,
        currency: input.currency.trim().toUpperCase(),
        reason: input.reason.trim(),
        status: 'SUBMITTED',
        submittedAt: now,
        updatedAt: now,
        reviews: [],
      }
      writeExtras({
        ...extras,
        myAllowances: [record, ...extras.myAllowances],
        receipts: {
          ...extras.receipts,
          [input.idempotencyKey]: { actor: identity.id, payload, id },
        },
      })
      return { id, replayed: false }
    })
  },

  async loadProjectRequests(status, signal) {
    const identity = await guardProfiles(signal)
    const store = readOrganization()
    const names = userMap()
    const branches = organizationBranches(store).map(b => ({ id: b.id, name: b.name }))
    const facilities = organizationFacilities(store).map(f => ({ id: f.id, branchId: f.branchId, name: f.name }))
    const supervisors = accounts
      .filter(a => a.grants.some(g => g.role === 'FIELD_SUPERVISOR'))
      .map(a => ({ id: a.id, name: names.get(a.id) ?? a.name }))
    const extras = readExtras()
    const filtered = status ? extras.projectRequests.filter(r => r.status === status) : extras.projectRequests
    return {
      identity,
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      canDecide: canDecideProjectRequests(identity),
      options: { branches, facilities, supervisors },
      requests: [...filtered].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    }
  },

  async approveProjectRequest(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardProfiles(signal)
      if (!canDecideProjectRequests(identity)) throw new AreaError('FORBIDDEN')
      if (validateApproveProjectRequest({
        branchId: input.branchId,
        supervisorId: input.supervisorId,
        startDate: input.startDate,
        endDate: input.endDate ?? '',
      })) throw new AreaError('VALIDATION')

      const extras = readExtras()
      const target = extras.projectRequests.find(r => r.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.status !== 'PENDING') throw new AreaError('CONFLICT')

      const names = userMap()
      const updated = extras.projectRequests.map(r =>
        r.id === input.id
          ? {
              ...r,
              status: 'APPROVED' as const,
              reviewedAt: new Date().toISOString(),
              reviewedByName: names.get(identity.id) ?? identity.name,
              rejectionReason: null,
            }
          : r,
      )
      writeExtras({ ...extras, projectRequests: updated })
      return { id: input.id, status: 'APPROVED' }
    })
  },

  async rejectProjectRequest(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardProfiles(signal)
      if (!canDecideProjectRequests(identity)) throw new AreaError('FORBIDDEN')
      if (validateRejectProjectRequest(input.rejectionReason)) throw new AreaError('VALIDATION')

      const extras = readExtras()
      const target = extras.projectRequests.find(r => r.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.status !== 'PENDING') throw new AreaError('CONFLICT')

      const names = userMap()
      const updated = extras.projectRequests.map(r =>
        r.id === input.id
          ? {
              ...r,
              status: 'REJECTED' as const,
              reviewedAt: new Date().toISOString(),
              reviewedByName: names.get(identity.id) ?? identity.name,
              rejectionReason: input.rejectionReason.trim(),
            }
          : r,
      )
      writeExtras({ ...extras, projectRequests: updated })
      return { id: input.id, status: 'REJECTED' }
    })
  },

  async loadProfiles(filters, signal) {
    const identity = await guardProfiles(signal)
    const store = readOrganization()
    const branches = new Map(organizationBranches(store).map(b => [b.id, b]))
    const projects = organizationProjects(store)
    const projectMap = new Map(projects.map(p => [p.id, p]))
    const activities = new Map(organizationActivities(store).map(a => [a.id, a]))
    const areas = organizationAreas(store)
    const names = userMap()
    const assignments = organizationAssignments(store)

    const volAccount = accounts.find(a => a.id === 'fictional-person-7')
    const demoAssigns = assignments
      .filter(a => a.volunteerId === 'fictional-person-7')
      .map(a => ({
        id: a.id,
        projectName: assignmentProjectName(a.activityId, activities, projectMap),
        branchName: branches.get(a.branchId)?.name ?? a.branchId,
        startDate: a.startDate,
        endDate: a.endDate || null,
        status: a.state,
      }))

    const allProfiles: VolunteerProfileRecord[] = [
      {
        id: 'fictional-person-7',
        fullName: names.get('fictional-person-7') ?? volAccount?.name ?? 'Demo 8',
        email: 'volunteer@example.test',
        phone: '+251911000108',
        departmentId: 'dept-outreach',
        departmentName: 'Community Outreach',
        preferredProjectId: 'fictional-project-a',
        preferredProjectName: projects.find(p => p.id === 'fictional-project-a')?.name ?? 'Demo community outreach project',
        skills: ['Community mobilization', 'Health education'],
        status: 'ACTIVE',
        activeAssignmentCount: demoAssigns.filter(a => a.status === 'ACTIVE').length,
        assignments: demoAssigns,
      },
      {
        id: 'fictional-vol-unassigned-1',
        fullName: 'Selam Bekele',
        email: 'selam.volunteer@example.test',
        phone: '+251911000244',
        departmentId: 'dept-youth',
        departmentName: 'Youth Health',
        preferredProjectId: 'fictional-project-a',
        preferredProjectName: projects.find(p => p.id === 'fictional-project-a')?.name ?? 'Demo community outreach project',
        skills: ['Peer counseling', 'First aid'],
        status: 'ACTIVE',
        activeAssignmentCount: 0,
        assignments: [],
      },
      {
        id: 'fictional-vol-unassigned-2',
        fullName: 'Dawit Tadesse',
        email: 'dawit.volunteer@example.test',
        phone: '+251911000319',
        departmentId: 'dept-outreach',
        departmentName: 'Community Outreach',
        preferredProjectId: areas.length ? 'fictional-project-b' : null,
        preferredProjectName: projects.find(p => p.id === 'fictional-project-b')?.name ?? 'Outside project',
        skills: ['Data collection', 'Translation'],
        status: 'ACTIVE',
        activeAssignmentCount: 0,
        assignments: [],
      },
    ]

    const q = (filters?.search ?? '').trim().toLowerCase()
    const filtered = allProfiles.filter(p => {
      if (filters?.unassignedOnly && p.activeAssignmentCount > 0) return false
      if (filters?.departmentId && p.departmentId !== filters.departmentId) return false
      if (filters?.projectId && p.preferredProjectId !== filters.projectId) return false
      if (q && !`${p.fullName} ${p.email} ${p.departmentName} ${p.skills.join(' ')}`.toLowerCase().includes(q)) {
        return false
      }
      return true
    })

    return {
      identity,
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      departments: [
        { id: 'dept-outreach', name: 'Community Outreach' },
        { id: 'dept-youth', name: 'Youth Health' },
      ],
      projects: projects.map(p => ({ id: p.id, name: p.name })),
      profiles: filtered,
    }
  },
}
