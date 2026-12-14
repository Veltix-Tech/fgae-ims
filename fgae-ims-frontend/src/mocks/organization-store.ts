import type { ProjectMetadata } from '../services/contracts/projects'
import type { Facility } from '../services/contracts/facilities'
import { AreaError, type Area, type AreaSnapshot } from '../services/contracts/areas'
import type { Branch } from '../services/contracts/branches'
import type { WorkLocation } from '../services/contracts/manager-overview'
import type { ActivityHistoryEntry, ActivityState, AllocationState } from '../services/contracts/activities'

export const organizationKey = 'fgae.synthetic.areas.v1'
export const baseLocations: WorkLocation[] = [
  { id: 'fictional-area-a', areaId: 'fictional-area-a', kind: 'area', name: 'Demo area A' },
  { id: 'fictional-area-b', areaId: 'fictional-area-b', kind: 'area', name: 'Demo area B' },
  { id: 'fictional-branch-a', areaId: 'fictional-area-a', kind: 'branch', name: 'Demo branch A' },
  { id: 'fictional-branch-b', areaId: 'fictional-area-b', kind: 'branch', name: 'Demo branch B' },
]

export interface StoredBranchAllocation {
  id: string
  branchId: string
  target: number
  dueDate: string
  state: AllocationState
}
export interface StoredActivityAllocation {
  id: string
  areaId: string
  branchId: string | null
  target: number
  dueDate: string
  state: AllocationState
  branchAllocations?: StoredBranchAllocation[]
}
export interface StoredActivity {
  id: string
  code: string
  title: string
  purpose: string
  projectId: string | null
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: number
  state: ActivityState
  version: number
  createdAt: string
  allocations: StoredActivityAllocation[]
  history: ActivityHistoryEntry[]
}

export interface StoredActivityReceipt {
  actor: string
  payload: string
  id: string
  detail?: unknown
}
export interface OrganizationStore {
  projects?: ProjectMetadata[]
  projectReceipts?: Record<string, { actor: string; payload: string; record: ProjectMetadata }>
  activities?: StoredActivity[]
  activityReceipts?: Record<string, StoredActivityReceipt>
  areas: Area[]
  branches?: Branch[]
  facilities?: Facility[]
  receipts: Record<string, { actor: string; payload: string; id: string; snapshot?: AreaSnapshot }>
}

export function readOrganization(): OrganizationStore {
  try {
    const raw = localStorage.getItem(organizationKey)
    if (!raw) return { areas: [], branches: [], receipts: {} }
    const d = JSON.parse(raw) as OrganizationStore
    if (
      (d.projects !== undefined && !Array.isArray(d.projects)) ||
      (d.activities !== undefined && !Array.isArray(d.activities)) ||
      !Array.isArray(d.areas) ||
      !d.receipts || typeof d.receipts !== 'object' ||
      (d.branches !== undefined && !Array.isArray(d.branches)) ||
      (d.facilities !== undefined && !Array.isArray(d.facilities))
    ) throw new Error()
    return d
  } catch {
    throw new AreaError('STORAGE_UNAVAILABLE')
  }
}

export function writeOrganization(data: OrganizationStore) {
  try { localStorage.setItem(organizationKey, JSON.stringify(data)) } catch { throw new AreaError('STORAGE_UNAVAILABLE') }
}

export function organizationAreas(data = readOrganization()): Area[] {
  const seeds: Area[] = baseLocations.filter(l => l.kind === 'area').map((l, i) => ({
    id: l.id, name: l.name, code: `DEMO-${i + 1}`, description: '', state: 'ACTIVE', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [],
  }))
  return [...new Map([...seeds, ...data.areas].map(a => [a.id, a])).values()]
}

export function organizationBranches(data = readOrganization()): Branch[] {
  const seeds: Branch[] = baseLocations.filter(l => l.kind === 'branch').map((l, i) => ({
    id: l.id, areaId: l.areaId, name: l.name, code: `BR-${i + 1}`, description: '', state: 'ACTIVE', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [],
  }))
  return [...new Map([...seeds, ...(data.branches ?? [])].map(b => [b.id, b])).values()]
}

export function readWorkLocations(): WorkLocation[] {
  return [
    ...organizationAreas().map(a => ({ id: a.id, areaId: a.id, name: a.name, kind: 'area' as const })),
    ...organizationBranches().map(b => ({ id: b.id, areaId: b.areaId, name: b.name, kind: 'branch' as const })),
  ]
}

let queue = Promise.resolve()
export function lockedOrganization<T>(fn: () => Promise<T>) {
  if (navigator.locks) return navigator.locks.request(organizationKey, fn)
  const next = queue.then(fn, fn)
  queue = next.then(() => undefined, () => undefined)
  return next
}

export function organizationFacilities(data = readOrganization()): Facility[] {
  const seeds: Facility[] = [
    { id: 'synthetic-facility-a1', branchId: 'fictional-branch-a', code: 'FAC-A1', name: 'Demo service point A', address: 'Demo branch A compound', state: 'ACTIVE', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [] },
    { id: 'synthetic-facility-a2', branchId: 'fictional-branch-a', code: 'FAC-A2', name: 'Demo youth center A', address: 'Demo community site A', state: 'ACTIVE', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [] },
    { id: 'synthetic-facility-a3', branchId: 'fictional-branch-a', code: 'FAC-A3', name: 'Demo former service point A', address: '', state: 'ARCHIVED', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [] },
    { id: 'synthetic-facility-b1', branchId: 'fictional-branch-b', code: 'FAC-B1', name: 'Demo service point B', address: 'Demo branch B compound', state: 'ACTIVE', version: 1, createdAt: '2026-11-09T09:00:00Z', history: [] },
  ]
  return [...new Map([...seeds, ...(data.facilities ?? [])].map(f => [f.id, f])).values()]
}

export function organizationProjects(data = readOrganization()): ProjectMetadata[] {
  const seeds: ProjectMetadata[] = ['a', 'b'].map(s => ({
    id: `fictional-project-${s}`,
    code: `DEMO-P-${s.toUpperCase()}`,
    name: s === 'a' ? 'Demo community outreach project' : 'Outside project',
    description: s === 'a' ? 'Coordinate community outreach, youth education and volunteer orientation.' : 'Community outreach in demo branch B.',
    startDate: '2026-11-01',
    endDate: '2026-12-31',
    state: 'ACTIVE',
    version: 1,
    createdAt: '2026-11-01T00:00:00Z',
    history: [],
  }))
  return [...new Map([...seeds, ...(data.projects ?? [])].map(p => [p.id, p])).values()]
}

const seedActivities: StoredActivity[] = [
  {
    id: 'synthetic-work-outreach', code: 'ACT-OUTREACH-01', title: 'Community outreach',
    purpose: 'Deliver community health education and outreach referrals through branch teams.',
    projectId: 'fictional-project-a', startDate: '2026-11-05', endDate: '2026-11-25',
    locationRequirement: 'Branch clinic or community outreach point', skills: 'Community mobilization',
    expectedParticipants: 3, state: 'IN_PROGRESS', version: 1, createdAt: '2026-11-01T08:00:00Z',
    allocations: [{ id: 'synthetic-work-outreach', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', target: 3, dueDate: '2026-11-25', state: 'IN_PROGRESS', branchAllocations: [{ id: 'synthetic-work-outreach', branchId: 'fictional-branch-a', target: 3, dueDate: '2026-11-25', state: 'IN_PROGRESS' }] }],
    history: [],
  },
  {
    id: 'synthetic-work-education', code: 'ACT-EDU-02', title: 'Youth education session',
    purpose: 'Facilitate youth peer education sessions across Demo area A.',
    projectId: 'fictional-project-a', startDate: '2026-11-10', endDate: '2026-11-28',
    locationRequirement: 'Youth center or partner school room', skills: 'Youth facilitation',
    expectedParticipants: 2, state: 'OPEN', version: 1, createdAt: '2026-11-02T08:00:00Z',
    allocations: [{ id: 'synthetic-work-education', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', target: 2, dueDate: '2026-11-28', state: 'ASSIGNED', branchAllocations: [{ id: 'synthetic-work-education', branchId: 'fictional-branch-a', target: 2, dueDate: '2026-11-28', state: 'ASSIGNED' }] }],
    history: [],
  },
  {
    id: 'synthetic-work-incoming', code: 'ACT-INFO-03', title: 'Community information session',
    purpose: 'Organize an open community information session awaiting branch placement in Demo area A.',
    projectId: 'fictional-project-a', startDate: '2026-11-15', endDate: '2026-12-02',
    locationRequirement: 'Accessible community hall', skills: '',
    expectedParticipants: 2, state: 'OPEN', version: 1, createdAt: '2026-11-03T08:00:00Z',
    allocations: [{ id: 'synthetic-work-incoming', areaId: 'fictional-area-a', branchId: null, target: 2, dueDate: '2026-12-02', state: 'ASSIGNED', branchAllocations: [] }],
    history: [],
  },
  {
    id: 'synthetic-work-completed', code: 'ACT-ORIENT-04', title: 'Volunteer orientation',
    purpose: 'Complete onboarding orientation for newly placed branch volunteers.',
    projectId: 'fictional-project-a', startDate: '2026-11-02', endDate: '2026-11-12',
    locationRequirement: 'Branch training room', skills: '',
    expectedParticipants: 1, state: 'COMPLETED', version: 1, createdAt: '2026-11-01T09:00:00Z',
    allocations: [{ id: 'synthetic-work-completed', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', target: 1, dueDate: '2026-11-12', state: 'COMPLETED', branchAllocations: [{ id: 'synthetic-work-completed', branchId: 'fictional-branch-a', target: 1, dueDate: '2026-11-12', state: 'COMPLETED' }] }],
    history: [],
  },
  {
    id: 'synthetic-work-outside', code: 'ACT-OUTSIDE-05', title: 'Branch B outreach',
    purpose: 'Run outreach support in Demo area B.',
    projectId: 'fictional-project-b', startDate: '2026-11-05', endDate: '2026-11-26',
    locationRequirement: 'Demo branch B service point', skills: '',
    expectedParticipants: 1, state: 'IN_PROGRESS', version: 1, createdAt: '2026-11-02T09:00:00Z',
    allocations: [{ id: 'synthetic-work-outside', areaId: 'fictional-area-b', branchId: 'fictional-branch-b', target: 1, dueDate: '2026-11-26', state: 'IN_PROGRESS', branchAllocations: [{ id: 'synthetic-work-outside', branchId: 'fictional-branch-b', target: 1, dueDate: '2026-11-26', state: 'IN_PROGRESS' }] }],
    history: [],
  },
]

export function organizationActivities(data = readOrganization()): StoredActivity[] {
  return [...new Map([...seedActivities, ...(data.activities ?? [])].map(a => [a.id, a])).values()]
}
