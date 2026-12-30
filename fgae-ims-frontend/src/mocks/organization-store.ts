import type { ProjectMetadata } from '../services/contracts/projects'
import type { Facility } from '../services/contracts/facilities'
import { AreaError, type Area, type AreaSnapshot } from '../services/contracts/areas'
import type { Branch } from '../services/contracts/branches'
import type { WorkLocation } from '../services/contracts/manager-overview'
import type { ActivityHistoryEntry, ActivityState, AllocationState } from '../services/contracts/activities'
import type { AssignmentHistoryEntry, AssignmentState, ConflictPolicy } from '../services/contracts/assignments'
import type { AttendanceHistoryEntry, AttendanceLocationState, AttendanceStatus, VerificationStatus } from '../services/contracts/attendance'
import type { EmploymentStatus, PersonnelAccountStatus, PersonnelDocument, PersonnelHistoryEntry } from '../services/contracts/personnel'
import type { MembershipDocument, MembershipHistoryEntry, MembershipPaymentEntry, MembershipReviewStatus, MembershipStatus } from '../services/contracts/membership'
import type { BudgetHistoryEntry, BudgetStatus } from '../services/contracts/budgets'
import type { AllowanceHistoryEntry, AllowanceState } from '../services/contracts/allowances'
import type { PayoutAttempt } from '../services/contracts/payouts'
import type { PaymentChannel, PaymentState } from '../services/contracts/payments'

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
export interface StoredAssignment {
  id: string
  activityId: string
  areaAllocationId: string
  branchAllocationId: string
  areaId: string
  branchId: string
  facilityId: string | null
  volunteerId: string
  supervisorId: string | null
  historicalSupervisorIds?: string[]
  startDate: string
  endDate: string
  state: AssignmentState
  conflictAcknowledged: boolean
  version: number
  createdAt: string
  updatedAt: string
  history: AssignmentHistoryEntry[]
}
export interface StoredAssignmentReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredAttendance {
  id: string
  assignmentId: string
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
  assignedSupervisorId: string | null
  reviewedById: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  decisionReason: string | null
  overrideByAdmin: boolean
  version: number
  submittedAt: string
  updatedAt: string
  history: AttendanceHistoryEntry[]
}
export interface StoredAttendanceReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredPersonnel {
  id: string
  name: string
  accountEmail?: string
  branchId: string
  jobTitle: string
  department: string
  contactPhone: string
  emergencyContact: string
  employment: EmploymentStatus
  account: PersonnelAccountStatus
  needsContactSeed: boolean
  notes: string
  documents: PersonnelDocument[]
  version: number
  createdAt: string
  updatedAt: string
  history: PersonnelHistoryEntry[]
}
export interface StoredPersonnelReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredMembership {
  id: string
  ownerId: string
  ownerName: string
  status: MembershipStatus
  review: MembershipReviewStatus | null
  categoryId: string | null
  category: string | null
  duesMinor: number | null
  expiresAt: string | null
  renewalEligible: boolean
  branchId: string | null
  contactPhone: string
  statement: string
  documents: MembershipDocument[]
  version: number
  updatedAt: string
  history: MembershipHistoryEntry[]
  payments: MembershipPaymentEntry[]
}
export interface StoredMembershipReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredBudget {
  id: string
  code: string
  title: string
  projectId: string
  branchId: string
  areaId: string
  allocatedMinor: number
  committedMinor: number
  availableMinor: number
  status: BudgetStatus
  fiscalYear: string
  notes: string
  version: number
  updatedAt: string
  history?: BudgetHistoryEntry[]
}
export interface StoredBudgetReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredAllowance {
  id: string
  title: string
  projectId: string
  branchId: string
  areaId: string
  budgetId: string | null
  volunteerId: string
  supervisorId: string
  attendanceId: string | null
  amountMinor: number
  state: AllowanceState
  createdBy: string
  verifiedBy: string | null
  approvedBy: string | null
  notes: string
  version: number
  updatedAt: string
  history?: AllowanceHistoryEntry[]
  payoutAttempts?: PayoutAttempt[]
}
export interface StoredAllowanceReceipt {
  actor: string
  payload: string
  id: string
  result?: unknown
}
export interface StoredPayment {
  id: string
  title: string
  feeCode: string
  payerId: string
  projectId: string
  branchId: string
  areaId: string
  amountMinor: number
  state: PaymentState
  channel: PaymentChannel
  providerRef: string | null
  receiptNumber: string | null
  confirmedAt: string | null
  version: number
  updatedAt: string
}
export interface StoredSettings {
  vmReviewMode: 'PEER_REQUIRED' | 'SUPER_ADMIN_ONLY'
  membershipRenewalEnabled: boolean
  membershipNote: string
  feesEnabled: boolean
  annualFeeMinor: number
  youthFeeMinor: number
  feeRequiredBeforeApproval: boolean
  assignmentConflictPolicy: ConflictPolicy
  version: number
  updatedAt: string
}
export interface StoredSettingsHistory {
  id: string
  at: string
  actorId: string
  actorName: string
  action: 'SETTINGS_UPDATE'
  reason: string
  summary: string
}
export interface OrganizationStore {
  projects?: ProjectMetadata[]
  projectReceipts?: Record<string, { actor: string; payload: string; record: ProjectMetadata }>
  activities?: StoredActivity[]
  activityReceipts?: Record<string, StoredActivityReceipt>
  assignments?: StoredAssignment[]
  assignmentReceipts?: Record<string, StoredAssignmentReceipt>
  assignmentConflictPolicy?: ConflictPolicy
  attendance?: StoredAttendance[]
  attendanceReceipts?: Record<string, StoredAttendanceReceipt>
  personnel?: StoredPersonnel[]
  personnelReceipts?: Record<string, StoredPersonnelReceipt>
  memberships?: StoredMembership[]
  membershipReceipts?: Record<string, StoredMembershipReceipt>
  budgets?: StoredBudget[]
  budgetReceipts?: Record<string, StoredBudgetReceipt>
  allowances?: StoredAllowance[]
  allowanceReceipts?: Record<string, StoredAllowanceReceipt>
  payoutReceipts?: Record<string, StoredAllowanceReceipt>
  payments?: StoredPayment[]
  paymentReceipts?: Record<string, StoredAllowanceReceipt>
  notificationsRead?: Record<string, string[]>
  settings?: StoredSettings
  settingsHistory?: StoredSettingsHistory[]
  settingsReceipts?: Record<string, StoredAllowanceReceipt>
  organizations?: StoredOrganizationRecord[]
  organizationReceipts?: Record<string, StoredAllowanceReceipt>
  tasks?: StoredTask[]
  taskReceipts?: Record<string, StoredAllowanceReceipt>
  taskSupervisors?: StoredTaskSupervisor[]
  taskSupervisorReceipts?: Record<string, StoredAllowanceReceipt>
  taskAssignments?: StoredTaskAssignment[]
  taskAssignmentReceipts?: Record<string, StoredAllowanceReceipt>
  taskProgress?: StoredTaskProgressSubmission[]
  taskProgressReceipts?: Record<string, StoredAllowanceReceipt>
  evaluations?: StoredPerformanceEvaluation[]
  evaluationReceipts?: Record<string, StoredAllowanceReceipt>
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
      (d.assignments !== undefined && !Array.isArray(d.assignments)) ||
      (d.attendance !== undefined && !Array.isArray(d.attendance)) ||
      (d.personnel !== undefined && !Array.isArray(d.personnel)) ||
      (d.memberships !== undefined && !Array.isArray(d.memberships)) ||
      (d.budgets !== undefined && !Array.isArray(d.budgets)) ||
      (d.allowances !== undefined && !Array.isArray(d.allowances)) ||
      (d.payments !== undefined && !Array.isArray(d.payments)) ||
      (d.notificationsRead !== undefined && (!d.notificationsRead || typeof d.notificationsRead !== 'object' || Array.isArray(d.notificationsRead))) ||
      (d.settingsHistory !== undefined && !Array.isArray(d.settingsHistory)) ||
      (d.organizations !== undefined && !Array.isArray(d.organizations)) ||
      (d.tasks !== undefined && !Array.isArray(d.tasks)) ||
      (d.taskSupervisors !== undefined && !Array.isArray(d.taskSupervisors)) ||
      (d.taskAssignments !== undefined && !Array.isArray(d.taskAssignments)) ||
      (d.taskProgress !== undefined && !Array.isArray(d.taskProgress)) ||
      (d.evaluations !== undefined && !Array.isArray(d.evaluations)) ||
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
    branchId: s === 'a' ? 'fictional-branch-a' : 'fictional-branch-b',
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

const seedAssignments: StoredAssignment[] = [
  {
    id: 'assignment-1',
    activityId: 'synthetic-work-outreach',
    areaAllocationId: 'synthetic-work-outreach',
    branchAllocationId: 'synthetic-work-outreach',
    areaId: 'fictional-area-a',
    branchId: 'fictional-branch-a',
    facilityId: 'synthetic-facility-a1',
    volunteerId: 'fictional-person-7',
    supervisorId: null,
    startDate: '2026-11-17',
    endDate: '2026-11-25',
    state: 'ACTIVE',
    conflictAcknowledged: false,
    version: 1,
    createdAt: '2026-11-16T08:00:00Z',
    updatedAt: '2026-11-16T08:00:00Z',
    history: [
      {
        id: 'assign-hist-1',
        actorId: 'fictional-person-3',
        actor: 'Demo 4',
        at: '2026-11-16T08:00:00Z',
        action: 'CREATE',
        reason: 'Initial outreach scheduling',
      },
    ],
  },
  {
    id: 'assignment-2',
    activityId: 'synthetic-work-completed',
    areaAllocationId: 'synthetic-work-completed',
    branchAllocationId: 'synthetic-work-completed',
    areaId: 'fictional-area-a',
    branchId: 'fictional-branch-a',
    facilityId: 'synthetic-facility-a3',
    volunteerId: 'fictional-person-7',
    supervisorId: 'fictional-person-5',
    startDate: '2026-11-05',
    endDate: '2026-11-12',
    state: 'COMPLETED',
    conflictAcknowledged: false,
    version: 1,
    createdAt: '2026-11-04T08:00:00Z',
    updatedAt: '2026-11-12T15:00:00Z',
    history: [
      {
        id: 'assign-hist-2',
        actorId: 'fictional-person-3',
        actor: 'Demo 4',
        at: '2026-11-04T08:00:00Z',
        action: 'CREATE',
        reason: 'Onboarding orientation assignment',
      },
    ],
  },
]

export function organizationAssignments(data = readOrganization()): StoredAssignment[] {
  return [...new Map([...seedAssignments, ...(data.assignments ?? [])].map(a => [a.id, a])).values()]
}

export function organizationConflictPolicy(data = readOrganization()): ConflictPolicy {
  return data.assignmentConflictPolicy === 'BLOCK' ? 'BLOCK' : 'WARN_ALLOW'
}

const seedAttendance: StoredAttendance[] = [
  {
    id: 'attendance-1',
    assignmentId: 'assignment-1',
    date: '2026-11-17',
    checkInTime: '08:30',
    checkOutTime: '12:45',
    attendance: 'PRESENT',
    verification: 'PENDING',
    evidence: true,
    evidenceLabel: 'Outreach sign-in sheet',
    locationState: 'DENIED',
    locationNote: 'Submitted without automatic location check; clinic sign-in sheet attached.',
    notes: 'Completed household health referrals at Demo branch A service point.',
    assignedSupervisorId: null,
    reviewedById: null,
    reviewedByName: null,
    reviewedAt: null,
    decisionReason: null,
    overrideByAdmin: false,
    version: 1,
    submittedAt: '2026-11-17T12:50:00Z',
    updatedAt: '2026-11-17T12:50:00Z',
    history: [
      {
        id: 'att-hist-1',
        actorId: 'fictional-person-7',
        actor: 'Demo 8',
        at: '2026-11-17T12:50:00Z',
        action: 'SUBMIT',
        verification: 'PENDING',
        reason: 'Clinic sign-in sheet attached.',
      },
    ],
  },
  {
    id: 'attendance-2',
    assignmentId: 'assignment-2',
    date: '2026-11-12',
    checkInTime: '08:00',
    checkOutTime: '14:00',
    attendance: 'PRESENT',
    verification: 'VERIFIED',
    evidence: true,
    evidenceLabel: 'Orientation register',
    locationState: 'CAPTURED',
    locationNote: 'Checked in at Demo branch A training room.',
    notes: 'Attended complete volunteer orientation.',
    assignedSupervisorId: 'fictional-person-5',
    reviewedById: 'fictional-person-5',
    reviewedByName: 'Demo 6',
    reviewedAt: '2026-11-12T15:00:00Z',
    decisionReason: 'Confirmed against Demo branch A orientation register.',
    overrideByAdmin: false,
    version: 1,
    submittedAt: '2026-11-12T14:15:00Z',
    updatedAt: '2026-11-12T15:00:00Z',
    history: [
      {
        id: 'att-hist-2',
        actorId: 'fictional-person-7',
        actor: 'Demo 8',
        at: '2026-11-12T14:15:00Z',
        action: 'SUBMIT',
        verification: 'PENDING',
        reason: null,
      },
      {
        id: 'att-hist-3',
        actorId: 'fictional-person-5',
        actor: 'Demo 6',
        at: '2026-11-12T15:00:00Z',
        action: 'VERIFY',
        verification: 'VERIFIED',
        reason: 'Confirmed against Demo branch A orientation register.',
      },
    ],
  },
]

export function organizationAttendance(data = readOrganization()): StoredAttendance[] {
  return [...new Map([...seedAttendance, ...(data.attendance ?? [])].map(a => [a.id, a])).values()]
}

const seedPersonnel: StoredPersonnel[] = [
  {
    id: 'synthetic-staff-1',
    name: 'Demo 2',
    accountEmail: 'hr@example.test',
    branchId: 'fictional-branch-a',
    jobTitle: 'HR officer',
    department: 'People & operations',
    contactPhone: '',
    emergencyContact: '',
    employment: 'ACTIVE',
    account: 'ACTIVE',
    needsContactSeed: true,
    notes: 'Scoped HR focal person for Demo branch A.',
    documents: [{ id: 'doc-staff-1', label: 'appointment-letter-demo2.pdf', uploadedAt: '2026-11-01T08:00:00Z' }],
    version: 1,
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-11-14T08:00:00Z',
    history: [],
  },
  {
    id: 'synthetic-staff-2',
    name: 'Demo 4',
    accountEmail: 'branch.manager@example.test',
    branchId: 'fictional-branch-a',
    jobTitle: 'Branch coordinator',
    department: 'Branch operations',
    contactPhone: '+251911000204',
    emergencyContact: 'Branch desk (+251110000204)',
    employment: 'ACTIVE',
    account: 'ACTIVE',
    needsContactSeed: false,
    notes: 'Coordinates assigned activities and volunteer schedules at Demo branch A.',
    documents: [{ id: 'doc-staff-2', label: 'branch-assignment-letter.pdf', uploadedAt: '2026-11-02T08:00:00Z' }],
    version: 1,
    createdAt: '2026-11-02T08:00:00Z',
    updatedAt: '2026-11-13T08:00:00Z',
    history: [],
  },
  {
    id: 'synthetic-staff-3',
    name: 'Demo personnel A',
    branchId: 'fictional-branch-a',
    jobTitle: '',
    department: 'Community outreach',
    contactPhone: '+251911000303',
    emergencyContact: '',
    employment: 'ON_LEAVE',
    account: 'NONE',
    needsContactSeed: false,
    notes: 'Job title pending HR confirmation.',
    documents: [],
    version: 1,
    createdAt: '2026-11-03T08:00:00Z',
    updatedAt: '2026-11-12T08:00:00Z',
    history: [],
  },
  {
    id: 'synthetic-staff-4',
    name: 'Demo personnel B',
    branchId: 'fictional-branch-b',
    jobTitle: 'Program assistant',
    department: 'Programs',
    contactPhone: '+251911000404',
    emergencyContact: '',
    employment: 'ACTIVE',
    account: 'NONE',
    needsContactSeed: false,
    notes: 'Supports Demo branch B program documentation.',
    documents: [],
    version: 1,
    createdAt: '2026-11-04T08:00:00Z',
    updatedAt: '2026-11-11T08:00:00Z',
    history: [],
  },
  {
    id: 'synthetic-staff-5',
    name: 'Demo former colleague',
    branchId: 'fictional-branch-b',
    jobTitle: 'Office assistant',
    department: 'Administration',
    contactPhone: '+251911000505',
    emergencyContact: '',
    employment: 'ENDED',
    account: 'SUSPENDED',
    needsContactSeed: false,
    notes: 'Historical staffing record retained after end of employment.',
    documents: [],
    version: 1,
    createdAt: '2026-11-05T08:00:00Z',
    updatedAt: '2026-11-10T08:00:00Z',
    history: [],
  },
]

export function organizationPersonnel(data = readOrganization()): StoredPersonnel[] {
  return [...new Map([...seedPersonnel, ...(data.personnel ?? [])].map(p => [p.id, p])).values()]
}

const seedMemberships: StoredMembership[] = [
  {
    id: 'synthetic-membership-9',
    ownerId: 'fictional-person-9',
    ownerName: 'Demo 10',
    status: 'ACTIVE_MEMBER',
    review: 'APPROVED',
    categoryId: 'demo-community',
    category: 'Demo community membership',
    duesMinor: 15000,
    expiresAt: null,
    renewalEligible: false,
    branchId: 'fictional-branch-a',
    contactPhone: '',
    statement: 'Sample active community membership record for demonstration.',
    documents: [],
    version: 1,
    updatedAt: '2026-11-17T08:00:00Z',
    history: [
      {
        id: 'membership-submitted',
        status: 'PENDING',
        at: '2026-11-01T08:00:00Z',
        actorName: 'Demo 10',
        note: '',
        category: 'Demo community membership',
        assistedBy: null,
        assistanceReason: null,
      },
      {
        id: 'membership-approved',
        status: 'APPROVED',
        at: '2026-11-03T08:00:00Z',
        actorName: 'Demo 5',
        note: '',
        category: 'Demo community membership',
        assistedBy: null,
        assistanceReason: null,
      },
    ],
    payments: [
      { id: 'synthetic-membership-payment-1', amountMinor: 15000, state: 'SUCCESSFUL', at: '2026-11-02T08:00:00Z' },
      { id: 'synthetic-membership-payment-2', amountMinor: 15000, state: 'PENDING', at: '2026-11-17T08:00:00Z' },
    ],
  },
  {
    id: 'synthetic-membership-7',
    ownerId: 'fictional-person-7',
    ownerName: 'Demo 8',
    status: 'APPLIED',
    review: 'RETURNED',
    categoryId: 'demo-community',
    category: 'Demo community membership',
    duesMinor: 15000,
    expiresAt: null,
    renewalEligible: false,
    branchId: 'fictional-branch-a',
    contactPhone: '',
    statement: 'Supporting community outreach activities at Demo branch A.',
    documents: [],
    version: 1,
    updatedAt: '2026-11-17T08:00:00Z',
    history: [
      {
        id: 'membership-returned-7',
        status: 'RETURNED',
        at: '2026-11-17T08:00:00Z',
        actorName: 'Demo 5',
        note: 'Please confirm the membership category.',
        category: 'Demo community membership',
        assistedBy: null,
        assistanceReason: null,
      },
    ],
    payments: [],
  },
]

export function organizationMemberships(data = readOrganization()): StoredMembership[] {
  return [...new Map([...seedMemberships, ...(data.memberships ?? [])].map(m => [m.ownerId, m])).values()]
}

// Fictional sample budget allocations (ETB minor units); live availability always comes from backend service.
const seedBudgets: StoredBudget[] = [
  {
    id: 'synthetic-budget-a',
    code: 'BUD-DEMO-A',
    title: 'Demo outreach allocation',
    projectId: 'fictional-project-a',
    branchId: 'fictional-branch-a',
    areaId: 'fictional-area-a',
    allocatedMinor: 400000,
    committedMinor: 150000,
    availableMinor: 250000,
    status: 'ACTIVE',
    fiscalYear: '2026',
    notes: 'Sample development allocation covering outreach volunteer allowances at Demo branch A.',
    version: 1,
    updatedAt: '2026-11-16T08:00:00Z',
  },
  {
    id: 'synthetic-budget-b',
    code: 'BUD-DEMO-B',
    title: 'Demo branch B allocation',
    projectId: 'fictional-project-b',
    branchId: 'fictional-branch-b',
    areaId: 'fictional-area-b',
    allocatedMinor: 180000,
    committedMinor: 60000,
    availableMinor: 120000,
    status: 'ACTIVE',
    fiscalYear: '2026',
    notes: 'Sample development allocation scoped to Outside project and Demo branch B.',
    version: 1,
    updatedAt: '2026-11-15T08:00:00Z',
  },
]

export function organizationBudgets(data = readOrganization()): StoredBudget[] {
  return [...new Map([...seedBudgets, ...(data.budgets ?? [])].map(b => [b.id, b])).values()]
}

// Seeded allowance workflow records matching participant-records.ts IDs/states (P06 separation).
const seedAllowances: StoredAllowance[] = (
  ['SUBMITTED', 'VERIFIED', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'RETURNED', 'CANCELLED'] as const
).map((state, index) => ({
  id: `synthetic-allowance-${index}`,
  title: `Community outreach allowance ${index + 1}`,
  projectId: 'fictional-project-a',
  branchId: 'fictional-branch-a',
  areaId: 'fictional-area-a',
  budgetId: 'synthetic-budget-a',
  volunteerId: 'fictional-person-7',
  supervisorId: 'fictional-person-5',
  attendanceId: index === 0 || index === 1 ? 'attendance-2' : index === 6 ? 'attendance-1' : null,
  amountMinor: (index + 1) * 10000,
  state,
  createdBy: 'fictional-person-8',
  verifiedBy: ['VERIFIED', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(state) ? 'fictional-person-5' : null,
  approvedBy: ['APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(state) ? 'fictional-finance-reviewer' : null,
  notes: `Sample development allowance covering outreach support item ${index + 1}.`,
  version: 1,
  updatedAt: `2026-11-${String(10 + index).padStart(2, '0')}T08:00:00Z`,
}))
seedAllowances.push(
  {
    ...seedAllowances[1]!,
    id: 'synthetic-allowance-own-request',
    title: 'Self-requested allowance check',
    createdBy: 'fictional-person-6',
    notes: 'Created by Demo 7 (Finance Officer) to verify P06 self-approval restriction.',
  },
  {
    ...seedAllowances[2]!,
    id: 'synthetic-allowance-own-approval',
    title: 'Self-approved allowance check',
    approvedBy: 'fictional-person-6',
    notes: 'Approved by Demo 7 (Finance Officer) to verify P06 disbursement separation.',
  },
  {
    ...seedAllowances[1]!,
    id: 'synthetic-allowance-outside',
    branchId: 'fictional-branch-b',
    areaId: 'fictional-area-b',
    projectId: 'fictional-project-b',
    budgetId: 'synthetic-budget-b',
    volunteerId: 'fictional-outside-volunteer',
    supervisorId: 'fictional-outside-supervisor',
    attendanceId: null,
    title: 'Outside branch allowance',
    notes: 'Scoped to Outside project and Demo branch B.',
  },
)

export function organizationAllowances(data = readOrganization()): StoredAllowance[] {
  return [...new Map([...seedAllowances, ...(data.allowances ?? [])].map(a => [a.id, a])).values()]
}

// Fictional sample membership fee/collection records (P08 — never confirmed policy).
const seedPayments: StoredPayment[] = (['PENDING', 'SUCCESSFUL', 'FAILED', 'CANCELLED'] as const).map((state, index) => ({
  id: `synthetic-collection-${index}`,
  title: `Demo collection ${index + 1}`,
  feeCode: 'DEMO-MEM-ANNUAL',
  payerId: 'fictional-person-7',
  projectId: 'fictional-project-a',
  branchId: 'fictional-branch-a',
  areaId: 'fictional-area-a',
  amountMinor: 15000,
  state,
  channel: 'MOBILE_MONEY',
  providerRef: state === 'PENDING' ? `PROV-PEND-${index}` : state === 'SUCCESSFUL' ? `PROV-OK-${index}` : null,
  receiptNumber: state === 'SUCCESSFUL' ? `RCT-DEMO-00${index + 1}` : null,
  confirmedAt: state === 'SUCCESSFUL' ? '2026-11-17T08:30:00Z' : null,
  version: 1,
  updatedAt: `2026-11-${String(14 + index).padStart(2, '0')}T08:00:00Z`,
}))
seedPayments.push({
  id: 'synthetic-member-pay-1',
  title: 'Demo community membership dues',
  feeCode: 'DEMO-MEM-ANNUAL',
  payerId: 'fictional-person-9',
  projectId: 'fictional-project-a',
  branchId: 'fictional-branch-a',
  areaId: 'fictional-area-a',
  amountMinor: 15000,
  state: 'SUCCESSFUL',
  channel: 'BANK_TRANSFER',
  providerRef: 'PROV-MEM-009',
  receiptNumber: 'RCT-DEMO-009',
  confirmedAt: '2026-11-02T08:00:00Z',
  version: 1,
  updatedAt: '2026-11-02T08:00:00Z',
})

export function organizationPayments(data = readOrganization()): StoredPayment[] {
  return [...new Map([...seedPayments, ...(data.payments ?? [])].map(p => [p.id, p])).values()]
}

export interface StoredOrganizationRecord {
  id: string
  code: string
  name: string
  description: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  status: 'ACTIVE' | 'INACTIVE'
  version: number
  updatedAt: string
}

export interface StoredDepartment {
  id: string
  code: string
  name: string
  isActive: boolean
}

export type StoredTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'

export interface StoredTask {
  id: string
  projectId: string
  departmentId: string
  title: string
  description: string | null
  priority: StoredTaskPriority
  startDate: string | null
  dueDate: string | null
  expectedDeliverables: string | null
  version: number
  updatedAt: string
}

export interface StoredTaskSupervisor {
  id: string
  taskId: string
  supervisorId: string
  assignedById: string
  status: 'ACTIVE' | 'REASSIGNED' | 'CANCELLED'
  notes: string | null
  assignedAt: string
  endedAt: string | null
}

const seedOrganizations: StoredOrganizationRecord[] = [
  {
    id: 'fictional-org-fgae',
    code: 'FGAE-HQ',
    name: 'Family Guidance Association of Ethiopia',
    description: 'Demonstration parent organization record synced with backend Organization schema.',
    email: 'info@example.test',
    phone: '+251115514111',
    website: 'https://fgae.example.test',
    address: 'Addis Ababa, Ethiopia',
    status: 'ACTIVE',
    version: 1,
    updatedAt: '2026-11-01T08:00:00Z',
  },
  {
    id: 'fictional-org-youth',
    code: 'FGAE-YOUTH',
    name: 'Demo Youth Outreach Network',
    description: 'Sample regional affiliate record for testing inactive/active status toggling.',
    email: 'youth@example.test',
    phone: null,
    website: null,
    address: 'Adama, Oromia',
    status: 'INACTIVE',
    version: 1,
    updatedAt: '2026-11-05T08:00:00Z',
  },
]

export const sampleDepartments: StoredDepartment[] = [
  { id: 'dept-health', code: 'HEALTH', name: 'Health Services', isActive: true },
  { id: 'dept-outreach', code: 'OUTREACH', name: 'Community Outreach', isActive: true },
  { id: 'dept-youth', code: 'YOUTH', name: 'Youth Programs', isActive: true },
  { id: 'dept-me', code: 'ME', name: 'Monitoring & Evaluation', isActive: true },
]

const seedTasks: StoredTask[] = [
  {
    id: 'synthetic-task-1',
    projectId: 'fictional-project-a',
    departmentId: 'dept-outreach',
    title: 'Conduct neighborhood awareness visits',
    description: 'Door-to-door community education covering preventive health services in Demo branch A.',
    priority: 'HIGH',
    startDate: '2026-11-10',
    dueDate: '2026-12-10',
    expectedDeliverables: 'Attendance register and 30 household visit summaries.',
    version: 1,
    updatedAt: '2026-11-10T08:00:00Z',
  },
  {
    id: 'synthetic-task-2',
    projectId: 'fictional-project-a',
    departmentId: 'dept-youth',
    title: 'Facilitate youth peer forum',
    description: 'Lead two interactive peer discussion sessions at the branch youth center.',
    priority: 'URGENT',
    startDate: '2026-11-15',
    dueDate: '2026-12-05',
    expectedDeliverables: 'Session facilitation notes and participant count sheet.',
    version: 1,
    updatedAt: '2026-11-15T08:00:00Z',
  },
  {
    id: 'synthetic-task-3',
    projectId: 'fictional-project-a',
    departmentId: 'dept-me',
    title: 'Compile monthly outreach summary',
    description: 'Consolidate verified attendance logs into the monthly branch progress brief.',
    priority: 'MEDIUM',
    startDate: '2026-11-20',
    dueDate: '2026-12-20',
    expectedDeliverables: 'Signed monthly summary spreadsheet.',
    version: 1,
    updatedAt: '2026-11-18T08:00:00Z',
  },
  {
    id: 'synthetic-task-4',
    projectId: 'fictional-project-b',
    departmentId: 'dept-health',
    title: 'Distribute clinic orientation kits',
    description: 'Prepare and deliver orientation booklets across Demo branch B.',
    priority: 'LOW',
    startDate: '2026-11-12',
    dueDate: '2026-12-18',
    expectedDeliverables: 'Signed kit handover receipts.',
    version: 1,
    updatedAt: '2026-11-12T08:00:00Z',
  },
]

const seedTaskSupervisors: StoredTaskSupervisor[] = [
  {
    id: 'synthetic-tsup-1',
    taskId: 'synthetic-task-1',
    supervisorId: 'fictional-person-5',
    assignedById: 'fictional-person-8',
    status: 'ACTIVE',
    notes: 'Primary supervisor for Demo branch A outreach visits.',
    assignedAt: '2026-11-10T09:00:00Z',
    endedAt: null,
  },
  {
    id: 'synthetic-tsup-2',
    taskId: 'synthetic-task-2',
    supervisorId: 'fictional-person-5',
    assignedById: 'fictional-person-8',
    status: 'ACTIVE',
    notes: 'Oversees youth center peer forums.',
    assignedAt: '2026-11-15T09:00:00Z',
    endedAt: null,
  },
]

export function organizationRecords(data = readOrganization()): StoredOrganizationRecord[] {
  return [...new Map([...seedOrganizations, ...(data.organizations ?? [])].map(o => [o.id, o])).values()]
}

export function organizationTasks(data = readOrganization()): StoredTask[] {
  return [...new Map([...seedTasks, ...(data.tasks ?? [])].map(t => [t.id, t])).values()]
}

export function organizationTaskSupervisors(data = readOrganization()): StoredTaskSupervisor[] {
  return [...new Map([...seedTaskSupervisors, ...(data.taskSupervisors ?? [])].map(s => [s.id, s])).values()]
}

export type StoredTaskAssignmentStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'

export interface StoredTaskAssignment {
  id: string
  taskId: string
  volunteerAssignmentId: string
  volunteerId: string
  assignedById: string
  status: StoredTaskAssignmentStatus
  assignedAt: string
  completedAt: string | null
  version: number
  updatedAt: string
}

export type StoredTaskProgressStatus = 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUESTED'
export type StoredTaskProgressDecision = 'APPROVED' | 'REVISION_REQUESTED'

export interface StoredTaskProgressEvidence {
  id: string
  submissionId: string
  originalName: string
  mediaType: string
  byteSize: number
  uploadedAt: string
}

export interface StoredTaskProgressReview {
  id: string
  submissionId: string
  reviewerId: string
  decision: StoredTaskProgressDecision
  notes: string | null
  reviewedAt: string
}

export interface StoredTaskProgressSubmission {
  id: string
  taskAssignmentId: string
  submittedById: string
  progressPercent: number
  description: string
  workCompleted: string | null
  challenges: string | null
  status: StoredTaskProgressStatus
  submittedAt: string
  updatedAt: string
  evidence: StoredTaskProgressEvidence[]
  reviews: StoredTaskProgressReview[]
}

const seedTaskAssignments: StoredTaskAssignment[] = [
  {
    id: 'synthetic-tassign-1',
    taskId: 'synthetic-task-1',
    volunteerAssignmentId: 'assignment-1',
    volunteerId: 'fictional-person-7',
    assignedById: 'fictional-person-5',
    status: 'IN_PROGRESS',
    assignedAt: '2026-11-16T10:00:00Z',
    completedAt: null,
    version: 1,
    updatedAt: '2026-11-18T09:00:00Z',
  },
  {
    id: 'synthetic-tassign-2',
    taskId: 'synthetic-task-2',
    volunteerAssignmentId: 'assignment-1',
    volunteerId: 'fictional-person-7',
    assignedById: 'fictional-person-5',
    status: 'PENDING',
    assignedAt: '2026-11-19T08:30:00Z',
    completedAt: null,
    version: 1,
    updatedAt: '2026-11-19T08:30:00Z',
  },
]

const seedTaskProgress: StoredTaskProgressSubmission[] = [
  {
    id: 'synthetic-tprog-1',
    taskAssignmentId: 'synthetic-tassign-1',
    submittedById: 'fictional-person-7',
    progressPercent: 60,
    description: 'Completed 18 of 30 household awareness visits across Demo branch A.',
    workCompleted: 'Logged visits 1-18 with preventive health handouts distributed.',
    challenges: 'Two households were unavailable during morning hours and rescheduled.',
    status: 'SUBMITTED',
    submittedAt: '2026-11-20T14:00:00Z',
    updatedAt: '2026-11-20T14:00:00Z',
    evidence: [
      {
        id: 'synthetic-tprog-ev-1',
        submissionId: 'synthetic-tprog-1',
        originalName: 'household-visit-log.pdf',
        mediaType: 'application/pdf',
        byteSize: 245760,
        uploadedAt: '2026-11-20T14:02:00Z',
      },
    ],
    reviews: [],
  },
  {
    id: 'synthetic-tprog-2',
    taskAssignmentId: 'synthetic-tassign-1',
    submittedById: 'fictional-person-7',
    progressPercent: 30,
    description: 'Initial neighborhood briefing and first 9 visits completed.',
    workCompleted: 'Prepared leaflet bundles and visited east block.',
    challenges: null,
    status: 'APPROVED',
    submittedAt: '2026-11-18T11:00:00Z',
    updatedAt: '2026-11-18T15:30:00Z',
    evidence: [],
    reviews: [
      {
        id: 'synthetic-tprog-rev-1',
        submissionId: 'synthetic-tprog-2',
        reviewerId: 'fictional-person-5',
        decision: 'APPROVED',
        notes: 'Good initial outreach pace and accurate visit notes.',
        reviewedAt: '2026-11-18T15:30:00Z',
      },
    ],
  },
]

export function organizationTaskAssignments(data = readOrganization()): StoredTaskAssignment[] {
  return [...new Map([...seedTaskAssignments, ...(data.taskAssignments ?? [])].map(a => [a.id, a])).values()]
}

export function organizationTaskProgress(data = readOrganization()): StoredTaskProgressSubmission[] {
  return [...new Map([...seedTaskProgress, ...(data.taskProgress ?? [])].map(p => [p.id, p])).values()]
}

export type StoredEvaluationStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED' | 'RETURNED_FOR_REVISION'
export type StoredEvaluationDecision = 'CONFIRMED' | 'RETURNED_FOR_REVISION'

export interface StoredEvaluationVersion {
  id: string
  evaluationId: string
  version: number
  overallRating: number
  feedback: string
  strengths: string | null
  areasForImprovement: string | null
  createdById: string
  submittedAt: string
}

export interface StoredEvaluationReview {
  id: string
  evaluationId: string
  versionId: string
  reviewerId: string
  decision: StoredEvaluationDecision
  notes: string | null
  reviewedAt: string
}

export interface StoredPerformanceEvaluation {
  id: string
  taskAssignmentId: string
  status: StoredEvaluationStatus
  currentVersion: number
  confirmedById: string | null
  confirmedAt: string | null
  createdAt: string
  updatedAt: string
  versions: StoredEvaluationVersion[]
  reviews: StoredEvaluationReview[]
}

const seedEvaluations: StoredPerformanceEvaluation[] = [
  {
    id: 'synthetic-eval-1',
    taskAssignmentId: 'synthetic-tassign-1',
    status: 'RETURNED_FOR_REVISION',
    currentVersion: 1,
    confirmedById: null,
    confirmedAt: null,
    createdAt: '2026-11-21T09:00:00Z',
    updatedAt: '2026-11-22T10:30:00Z',
    versions: [
      {
        id: 'synthetic-eval-v1',
        evaluationId: 'synthetic-eval-1',
        version: 1,
        overallRating: 8,
        feedback: 'Strong community rapport and thorough household documentation throughout outreach.',
        strengths: 'Clear communication, reliable punctuality, accurate visit summaries.',
        areasForImprovement: 'Follow up earlier on rescheduled afternoon households.',
        createdById: 'fictional-person-5',
        submittedAt: '2026-11-21T09:00:00Z',
      },
    ],
    reviews: [
      {
        id: 'synthetic-eval-rev-1',
        evaluationId: 'synthetic-eval-1',
        versionId: 'synthetic-eval-v1',
        reviewerId: 'fictional-person-8',
        decision: 'RETURNED_FOR_REVISION',
        notes: 'Please add a short note on final household count once remaining visits close.',
        reviewedAt: '2026-11-22T10:30:00Z',
      },
    ],
  },
]

export function organizationEvaluations(data = readOrganization()): StoredPerformanceEvaluation[] {
  return [...new Map([...seedEvaluations, ...(data.evaluations ?? [])].map(e => [e.id, e])).values()]
}
