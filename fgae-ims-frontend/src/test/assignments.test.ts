import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { activityService } from '../mocks/activities'
import { assignmentService } from '../mocks/assignments'
import { branchService } from '../mocks/branches'
import { managerOverviewService } from '../mocks/manager-overview'
import { participantOverviewService } from '../mocks/participant-overview'
import { projectService } from '../mocks/projects'
import { volunteerService } from '../mocks/volunteers'
import { reviewService } from '../mocks/review'
import { accounts } from '../mocks/identities'
import { organizationKey, readOrganization, writeOrganization } from '../mocks/organization-store'
import { assignmentCopy } from '../features/assignments/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  assignmentScheduleBlocked,
  canReadAssignmentRecord,
  canReadAssignments,
  canScheduleAssignments,
  canScheduleBranch,
  detectAssignmentConflicts,
  mapAssignmentCreated,
  mapAssignmentDetail,
  mapAssignmentImpact,
  mapAssignments,
  mapAssignmentUpdated,
  validateAssignmentInput,
  type AssignmentInput,
} from '../services/contracts/assignments'
import { attendanceService } from '../mocks/attendance'

const files = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../mocks/registration-store', () => ({
  readRegistrationItem: vi.fn(async (k: string) => files.get(k) ?? null),
  writeRegistrationItem: vi.fn(async (k: string, v: unknown) => files.set(k, v)),
  updateDraft: vi.fn(),
}))

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => files.clear())

const login = (email = 'super.admin@example.test') => authService.signIn({ email, password: 'Demo-only-2026!' })

const createInput = (patch: Partial<AssignmentInput> = {}): AssignmentInput => ({
  allocationId: 'synthetic-work-education',
  volunteerId: 'fictional-person-7',
  supervisorId: 'fictional-person-5',
  facilityId: 'synthetic-facility-a1',
  startDate: '2026-11-26',
  endDate: '2026-11-28',
  conflictAcknowledged: false,
  reason: 'Assign branch youth facilitator',
  idempotencyKey: crypto.randomUUID(),
  ...patch,
})

describe('ASSIGN-01 / ASSIGN-02 assignments service and contracts', () => {
  it('enforces all 10 role permissions, read variants, scheduling authority and PII exclusion', async () => {
    await expect(assignmentService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const readable = ready && acc.grants.some(g =>
        ['SUPER_ADMIN', 'BRANCH_MANAGER', 'AREA_MANAGER', 'VOLUNTEER_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR', 'VOLUNTEER'].includes(g.role))
      const writable = ready && acc.grants.some(g => ['SUPER_ADMIN', 'BRANCH_MANAGER'].includes(g.role))
      expect(canReadAssignments(acc)).toBe(readable)
      expect(canScheduleAssignments(acc)).toBe(writable)
    }

    await login('super.admin@example.test')
    const sa = await assignmentService.load()
    expect(sa.variant).toBe('global')
    expect(sa.records).toHaveLength(2)
    expect(sa.workOptions.length).toBeGreaterThanOrEqual(2)
    expect(sa.volunteers).toHaveLength(1)
    expect(sa.supervisors).toHaveLength(1)
    const serialized = JSON.stringify(sa.records)
    expect(serialized).not.toContain('@example.test')

    // Branch Manager A: scoped to Branch A, can schedule
    await login('branch.manager@example.test')
    const bm = await assignmentService.load()
    expect(bm.variant).toBe('branch')
    expect(bm.workOptions.every(w => w.branchId === 'fictional-branch-a')).toBe(true)

    // Scoped read-only managers receive no schedule options and cannot create
    for (const [email, variant] of [
      ['area.manager@example.test', 'area'],
      ['volunteer.manager@example.test', 'volunteer_manager'],
      ['project.manager@example.test', 'project'],
    ] as const) {
      await login(email)
      const s = await assignmentService.load()
      expect(s.variant).toBe(variant)
      expect(s.workOptions).toEqual([])
      expect(s.volunteers).toEqual([])
      expect(s.supervisors).toEqual([])
      await expect(assignmentService.create(createInput())).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Field Supervisor sees only supervised records (assignment-2), not assignment-1
    await login('field.supervisor@example.test')
    const fs = await assignmentService.load()
    expect(fs.variant).toBe('supervisor')
    expect(fs.records.map(r => r.id)).toEqual(['assignment-2'])
    await expect(assignmentService.create(createInput())).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Volunteer sees own records only
    await login('volunteer@example.test')
    const vol = await assignmentService.load()
    expect(vol.variant).toBe('volunteer')
    expect(vol.records).toHaveLength(2)
    await expect(assignmentService.create(createInput())).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // HR, Finance Officer, Member, first-login temporary denied
    for (const email of ['hr@example.test', 'finance.officer@example.test', 'member@example.test', 'first.branch.manager@example.test']) {
      await login(email)
      await expect(assignmentService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('completes J04 propagation across overviews, activities, branch progress, projects and volunteers', async () => {
    await login('super.admin@example.test')
    const act = (await activityService.create({
      code: 'J04-ACT-01',
      title: 'J04 outreach sprint',
      purpose: 'Exercise full J04 allocation and assignment propagation.',
      projectId: 'fictional-project-a',
      startDate: '2026-12-05',
      endDate: '2026-12-20',
      locationRequirement: 'Community clinic point',
      skills: '',
      expectedParticipants: 4,
      state: 'OPEN',
      allocations: [
        { areaId: 'fictional-area-a', target: 2, dueDate: '2026-12-18' },
        { areaId: 'fictional-area-b', target: 2, dueDate: '2026-12-19' },
      ],
      reason: 'Launch J04 activity',
      idempotencyKey: crypto.randomUUID(),
    })).record

    // Area Manager A allocates 2 places to Branch A
    await login('area.manager@example.test')
    const allocRes = await activityService.allocate({
      activityId: act.id,
      version: act.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 2, dueDate: '2026-12-16' }],
      reason: 'Assign work to Demo branch A',
      idempotencyKey: crypto.randomUUID(),
    })
    const branchAllocId = allocRes.record.allocations[0]!.branchAllocations![0]!.id

    // Branch Manager A assigns Demo 8 + Field Supervisor Demo 6 + Facility FAC-A2
    await login('branch.manager@example.test')
    const scheduled = await assignmentService.create(createInput({
      allocationId: branchAllocId,
      facilityId: 'synthetic-facility-a2',
      startDate: '2026-12-06',
      endDate: '2026-12-14',
      reason: 'Place active branch volunteer with supervisor',
    }))
    expect(scheduled.replayed).toBe(false)
    expect(scheduled.record).toMatchObject({
      activityId: act.id,
      branchId: 'fictional-branch-a',
      facilityId: 'synthetic-facility-a2',
      volunteerId: 'fictional-person-7',
      supervisorId: 'fictional-person-5',
      state: 'ACTIVE',
      needsSupervisor: false,
      version: 1,
    })

    // Branch Manager overview unfilled dropped by 1 & active work incremented
    const bmOverview = (await managerOverviewService.load('branch-manager')).overview
    expect(bmOverview.work.some(w => w.id === branchAllocId && w.assigned === 1)).toBe(true)

    // Field Supervisor now sees the newly supervised assignment
    await login('field.supervisor@example.test')
    const fsAssigns = await assignmentService.load()
    expect(fsAssigns.records.some(r => r.id === scheduled.record.id)).toBe(true)
    const fsOverview = (await participantOverviewService.load('field-supervisor')).overview
    expect(fsOverview.assignments.some(a => a.id === scheduled.record.id)).toBe(true)

    // Volunteer sees the newly assigned work
    await login('volunteer@example.test')
    const volOverview = (await participantOverviewService.load('volunteer')).overview
    expect(volOverview.assignments.some(a => a.id === scheduled.record.id)).toBe(true)

    // Area Manager branch progress & activity detail & Project detail reflect the assignment
    await login('area.manager@example.test')
    const bp = await activityService.branchProgress()
    const bpRow = bp.records.find(r => r.activityId === act.id)!
    expect(bpRow.assignedTotal).toBe(1)
    expect(bpRow.branches[0]!.assigned).toBe(1)
    // Now cannot remove assigned branch or shrink target below 1
    await expect(activityService.allocate({
      activityId: act.id,
      version: allocRes.record.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 0, dueDate: '2026-12-16' }],
      reason: 'Shrink invalid',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(activityService.allocate({
      activityId: act.id,
      version: allocRes.record.version,
      areaId: 'fictional-area-a',
      branches: [],
      reason: 'Drop assigned branch',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Super Admin sees volunteer & project & branch impact synchronized
    await login('super.admin@example.test')
    const proj = await projectService.detail('fictional-project-a')
    expect(proj.record.summary.work.some(w => w.id === branchAllocId && w.volunteerIds.includes('fictional-person-7'))).toBe(true)
    const volDetail = await volunteerService.detail('fictional-person-7', new AbortController().signal)
    expect(volDetail.work.some(w => w.id === scheduled.record.id)).toBe(true)
    const bImpact = await branchService.impact('fictional-branch-a')
    expect(bImpact.linkedRecords).toBeGreaterThanOrEqual(8)
  })

  it('enforces overlap conflict policies, eligible volunteers/supervisors, capacity limits and duplicates', async () => {
    await login('super.admin@example.test')
    // Overlapping schedule with assignment-1 (2026-11-17..2026-11-25) rejected unless conflictAcknowledged
    await expect(assignmentService.create(createInput({
      allocationId: 'synthetic-work-education',
      startDate: '2026-11-18',
      endDate: '2026-11-24',
      conflictAcknowledged: false,
    }))).rejects.toMatchObject({ code: 'VALIDATION' })

    // Explicit conflict decision accepted under WARN_ALLOW policy
    const overlapOk = await assignmentService.create(createInput({
      allocationId: 'synthetic-work-education',
      startDate: '2026-11-18',
      endDate: '2026-11-24',
      conflictAcknowledged: true,
      reason: 'Confirmed overlap for short youth session',
    }))
    expect(overlapOk.record.conflictAcknowledged).toBe(true)

    // Duplicate active assignment on the SAME branch allocation blocked
    await expect(assignmentService.create(createInput({
      allocationId: 'synthetic-work-education',
      startDate: '2026-11-26',
      endDate: '2026-11-28',
    }))).rejects.toMatchObject({ code: 'DUPLICATE' })

    // Switch conflictPolicy to BLOCK -> overlapping assignment rejected even if acknowledged
    const s1 = readOrganization()
    writeOrganization({ ...s1, assignmentConflictPolicy: 'BLOCK' })
    const secondAct = (await activityService.create({
      code: 'BLK-ACT-01',
      title: 'Strict conflict block check',
      purpose: 'Test BLOCK policy enforcement.',
      projectId: 'fictional-project-a',
      startDate: '2026-11-15',
      endDate: '2026-11-28',
      locationRequirement: 'Room B',
      skills: '',
      expectedParticipants: 1,
      state: 'OPEN',
      allocations: [{ areaId: 'fictional-area-a', target: 1, dueDate: '2026-11-28' }],
      reason: 'Create test activity',
      idempotencyKey: crypto.randomUUID(),
    })).record
    const blkAlloc = (await activityService.allocate({
      activityId: secondAct.id,
      version: secondAct.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 1, dueDate: '2026-11-28' }],
      reason: 'Allocate 1 slot',
      idempotencyKey: crypto.randomUUID(),
    })).record.allocations[0]!.branchAllocations![0]!.id

    await expect(assignmentService.create(createInput({
      allocationId: blkAlloc,
      startDate: '2026-11-20',
      endDate: '2026-11-22',
      conflictAcknowledged: true,
    }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Capacity limit enforcement (1 slot filled -> 2nd volunteer blocked)
    // Register & approve second volunteer in Branch A
    const regData = await reviewService.load(new AbortController().signal)
    const doc = await reviewService.upload(new File(['%PDF-1.7 test'], 'id.pdf', { type: 'application/pdf' }), 'identity', new AbortController().signal, () => {})
    const v2 = await reviewService.register({
      fields: { fullName: 'Branch A Volunteer 2', email: 'v2.branch.a@example.test', phone: '0911223344', birthDate: '2000-01-01', gender: 'FEMALE', branchId: 'fictional-branch-a' },
      documents: [doc],
      supervisorId: null,
      confirmed: true,
      configVersion: regData.config.version,
      idempotencyKey: crypto.randomUUID(),
    })
    await assignmentService.create(createInput({
      allocationId: blkAlloc,
      volunteerId: v2.record.application.ownerId,
      startDate: '2026-11-20',
      endDate: '2026-11-22',
    }))

    // Register inactive/Branch-B volunteer -> rejected on Branch A & full capacity check
    const doc3 = await reviewService.upload(new File(['%PDF-1.7 test'], 'id3.pdf', { type: 'application/pdf' }), 'identity', new AbortController().signal, () => {})
    const vb = await reviewService.register({
      fields: { fullName: 'Branch B Volunteer', email: 'v.branch.b@example.test', phone: '0911223355', birthDate: '2000-01-01', gender: 'MALE', branchId: 'fictional-branch-b' },
      documents: [doc3],
      supervisorId: null,
      confirmed: true,
      configVersion: regData.config.version,
      idempotencyKey: crypto.randomUUID(),
    })
    await expect(assignmentService.create(createInput({ allocationId: blkAlloc, volunteerId: vb.record.application.ownerId }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Branch A supervisor rejected for Branch B activity allocation
    await expect(assignmentService.create(createInput({
      allocationId: 'synthetic-work-outside',
      volunteerId: vb.record.application.ownerId,
      supervisorId: 'fictional-person-5',
      facilityId: 'synthetic-facility-b1',
      startDate: '2026-11-10',
      endDate: '2026-11-20',
    }))).rejects.toMatchObject({ code: 'VALIDATION' })

    // Newly scheduled active volunteer v2 is protected from deactivation; inactive v3 is blocked from scheduling
    const v2Maint = (await volunteerService.detail(v2.record.application.ownerId, new AbortController().signal)).record
    await expect(volunteerService.update({
      id: v2Maint.id,
      version: v2Maint.version,
      name: v2Maint.name,
      branchId: 'fictional-branch-a',
      supervisorId: null,
      state: 'INACTIVE',
      phone: '+251911223344',
      birthDate: '2000-01-01',
      gender: 'FEMALE',
      reason: 'Attempt deactivation while active assignment exists',
      confirmed: true,
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    const doc4 = await reviewService.upload(new File(['%PDF-1.7 test'], 'id4.pdf', { type: 'application/pdf' }), 'identity', new AbortController().signal, () => {})
    const v3 = await reviewService.register({
      fields: { fullName: 'Branch A Volunteer 3', email: 'v3.branch.a@example.test', phone: '0911223366', birthDate: '2000-01-01', gender: 'FEMALE', branchId: 'fictional-branch-a' },
      documents: [doc4],
      supervisorId: null,
      confirmed: true,
      configVersion: regData.config.version,
      idempotencyKey: crypto.randomUUID(),
    })
    const v3Maint = (await volunteerService.detail(v3.record.application.ownerId, new AbortController().signal)).record
    await volunteerService.update({
      id: v3Maint.id,
      version: v3Maint.version,
      name: v3Maint.name,
      branchId: 'fictional-branch-a',
      supervisorId: null,
      state: 'INACTIVE',
      phone: '+251911223366',
      birthDate: '2000-01-01',
      gender: 'FEMALE',
      reason: 'Deactivate for eligibility check',
      confirmed: true,
      idempotencyKey: crypto.randomUUID(),
    })
    await expect(assignmentService.create(createInput({
      allocationId: 'synthetic-work-education',
      volunteerId: v3.record.application.ownerId,
      startDate: '2026-11-26',
      endDate: '2026-11-28',
    }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
  })

  it('supports idempotent replay, concurrency locking, storage failure rollback, abort, and live DTO validation', async () => {
    const sa = await login('super.admin@example.test')
    const req = createInput()

    const snapBefore = await assignmentService.load()
    const beforeStorage = localStorage.getItem(organizationKey)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(assignmentService.create(createInput())).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    spy.mockRestore()
    expect(localStorage.getItem(organizationKey)).toBe(beforeStorage)

    const pair = await Promise.allSettled([
      assignmentService.create(req),
      assignmentService.create(req),
    ])
    // Second serialized request with identical idempotency key & payload replays safely
    expect(pair.filter(p => p.status === 'fulfilled')).toHaveLength(2)
    const fulfilled = pair.map(p => (p as PromiseFulfilledResult<Awaited<ReturnType<typeof assignmentService.create>>>).value)
    expect(fulfilled.some(r => r.replayed)).toBe(true)
    expect(fulfilled[0]!.record.id).toBe(fulfilled[1]!.record.id)

    await expect(assignmentService.create({ ...req, reason: 'Tampered payload' })).rejects.toMatchObject({ code: 'CONFLICT' })

    const ctrl = new AbortController()
    ctrl.abort()
    await expect(assignmentService.load(ctrl.signal)).rejects.toThrow()

    const snap = await assignmentService.load()
    expect(mapAssignments(snap, sa).records.length).toBe(snap.records.length)
    expect(() => mapAssignments({ ...snap, records: [{ ...snap.records[0]!, email: 'leak@example.test' }] }, sa)).toThrow()
    expect(() => mapAssignments({ ...snap, ownerId: 'foreign' }, sa)).toThrow()
    const bm = accounts.find(a => a.email === 'branch.manager@example.test')!
    expect(canScheduleBranch(bm, 'fictional-branch-a')).toBe(true)
    expect(canScheduleBranch(bm, 'fictional-branch-b')).toBe(false)
    expect(canReadAssignmentRecord(bm, snap.records[0]!)).toBe(true)

    const volBefore = snapBefore.volunteers[0]!
    expect(detectAssignmentConflicts(volBefore, 'synthetic-work-education', '2026-11-18', '2026-11-24').overlaps.length).toBeGreaterThan(0)
    expect(assignmentScheduleBlocked(createInput({ startDate: '2026-11-18', endDate: '2026-11-24' }), {
      identity: sa,
      conflictPolicy: 'WARN_ALLOW',
      workOptions: snapBefore.workOptions,
      volunteers: snapBefore.volunteers,
      supervisors: snapBefore.supervisors,
      facilities: snapBefore.facilities,
    })).toBe('conflictAck')
    expect(assignmentScheduleBlocked(createInput({ startDate: '2026-11-26', endDate: '2026-11-28' }), {
      identity: sa,
      conflictPolicy: 'WARN_ALLOW',
      workOptions: snap.workOptions,
      volunteers: snap.volunteers,
      supervisors: snap.supervisors,
      facilities: snap.facilities,
    })).toBe('duplicateAssignment')
    expect(() => validateAssignmentInput({ ...req, reason: 'no' })).toThrow()

    // Live AuthClient contract test for GET /assignments and POST /assignments
    const liveReq = createInput()
    const liveSnap = snap
    const liveCreated = fulfilled[0]!
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: { record: liveCreated.record, snapshot: liveCreated.snapshot, replayed: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response(JSON.stringify({ success: true, data: liveSnap }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapAssignments(await liveClient.organization('/assignments', 'GET'), sa).records.length).toBe(snap.records.length)
    expect(mapAssignmentCreated(await liveClient.organization('/assignments', 'POST', liveReq), sa, req).record.id).toBe(req.allocationId === liveCreated.record.branchAllocationId ? liveCreated.record.id : '')
    expect(fetcher).toHaveBeenLastCalledWith('/api/assignments', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'Idempotency-Key': liveReq.idempotencyKey }) }))
  })

  it('maintains EN/AM assignmentCopy key parity without Ethiopic full stops', () => {
    const enKeys = Object.keys(assignmentCopy.en).sort()
    const amKeys = Object.keys(assignmentCopy.am).sort()
    expect(amKeys).toEqual(enKeys)
    for (const v of Object.values(assignmentCopy.am)) {
      expect(v.trim().length).toBeGreaterThan(0)
      expect(v).not.toContain('።')
    }
  })

  it('supports ASSIGN-03 detail and ASSIGN-04 edit, supervisor changes preserving historical ownership, completion guards and termination', async () => {
    const sa = await login('super.admin@example.test')
    const detail = await assignmentService.detail('assignment-1')
    expect(detail.record).toMatchObject({ id: 'assignment-1', state: 'ACTIVE', supervisorId: null })
    expect(detail.attendance).toHaveLength(1)
    expect(detail.attendance[0]).toMatchObject({ id: 'attendance-1', verification: 'PENDING', locationState: 'DENIED' })

    // Assign supervisor, verify attendance-1, then clear supervisor to verify historical reviewer & historical supervision persist
    await login('branch.manager@example.test')
    const impact = await assignmentService.impact('assignment-1')
    expect(impact.pendingAttendance).toBe(1)

    const addSupReq = {
      id: 'assignment-1',
      version: detail.record.version,
      facilityId: 'synthetic-facility-a2',
      supervisorId: 'fictional-person-5',
      startDate: '2026-11-17',
      endDate: '2026-11-25',
      state: 'ACTIVE' as const,
      conflictAcknowledged: false,
      reason: 'Assign branch field supervisor for clinic attendance review',
      idempotencyKey: crypto.randomUUID(),
    }
    const addedSup = await assignmentService.update(addSupReq)
    expect(addedSup.replayed).toBe(false)
    expect(addedSup.detail.record.supervisorId).toBe('fictional-person-5')
    expect(addedSup.detail.attendance[0]!.assignedSupervisorId).toBe('fictional-person-5')

    // Cannot mark COMPLETED while pending attendance exists
    await expect(assignmentService.update({
      ...addSupReq,
      version: addedSup.detail.record.version,
      state: 'COMPLETED',
      reason: 'Try premature completion',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Field Supervisor reviews attendance-1
    await login('field.supervisor@example.test')
    const verified = await attendanceService.verify({
      id: 'attendance-1',
      version: 1,
      decision: 'VERIFIED',
      reason: 'Verified manual clinic sign-in log',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(verified.record.verification).toBe('VERIFIED')

    // Branch Manager unassigns Field Supervisor & validates historical ownership + historical read access
    await login('branch.manager@example.test')
    const v2 = (await assignmentService.detail('assignment-1')).record
    const swapped = await assignmentService.update({
      id: 'assignment-1',
      version: v2.version,
      facilityId: 'synthetic-facility-a2',
      supervisorId: null,
      startDate: '2026-11-17',
      endDate: '2026-11-25',
      state: 'ACTIVE',
      conflictAcknowledged: false,
      reason: 'Reassign supervisor slot after shift rotation',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(swapped.detail.record.historicalSupervisorIds).toContain('fictional-person-5')
    expect(swapped.detail.attendance[0]).toMatchObject({ reviewedById: 'fictional-person-5', reviewedByName: 'Demo 6', verification: 'VERIFIED' })
    expect(swapped.detail.record.history.at(-1)?.before?.supervisorId).toBe('fictional-person-5')
    expect(swapped.detail.record.history.at(-1)?.after?.supervisorId).toBeNull()

    // Previous Field Supervisor retains historical read access on assignment-1 even after reassignment
    await login('field.supervisor@example.test')
    const fsDetail = await assignmentService.detail('assignment-1')
    expect(fsDetail.record.id).toBe('assignment-1')
    expect(fsDetail.supervisors).toEqual([])
    expect(fsDetail.facilities).toEqual([])

    // No-op & stale version checks + idempotent replay after later edits
    await login('branch.manager@example.test')
    await expect(assignmentService.update({
      ...addSupReq,
      version: swapped.detail.record.version - 1,
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(assignmentService.update({
      id: 'assignment-1',
      version: swapped.detail.record.version,
      facilityId: 'synthetic-facility-a2',
      supervisorId: null,
      startDate: '2026-11-17',
      endDate: '2026-11-25',
      state: 'ACTIVE',
      conflictAcknowledged: false,
      reason: 'No actual field modification',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'VALIDATION' })

    const replayAdd = await assignmentService.update(addSupReq)
    expect(replayAdd.replayed).toBe(true)
    expect(replayAdd.detail.record.version).toBe(addSupReq.version + 1)

    // Terminate preserves attendance and frees branch allocation capacity; ended record is read-only
    const beforeCap = (await assignmentService.load()).workOptions.find(w => w.allocationId === 'synthetic-work-outreach')!.remaining
    const ended = await assignmentService.update({
      id: 'assignment-1',
      version: swapped.detail.record.version,
      facilityId: 'synthetic-facility-a2',
      supervisorId: null,
      startDate: '2026-11-17',
      endDate: '2026-11-25',
      state: 'TERMINATED',
      conflictAcknowledged: false,
      reason: 'End assignment early cleanly',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(ended.detail.record.state).toBe('TERMINATED')
    expect(ended.detail.attendance).toHaveLength(1)
    const afterCap = (await assignmentService.load()).workOptions.find(w => w.allocationId === 'synthetic-work-outreach')!.remaining
    expect(afterCap).toBe(beforeCap + 1)
    await expect(assignmentService.update({
      id: 'assignment-1',
      version: ended.detail.record.version,
      facilityId: 'synthetic-facility-a2',
      supervisorId: null,
      startDate: '2026-11-17',
      endDate: '2026-11-25',
      state: 'ACTIVE',
      conflictAcknowledged: false,
      reason: 'Cannot reopen ended assignment',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Non-branch-manager roles denied detail/impact/edit across scopes
    await login('area.manager@example.test')
    await expect(assignmentService.impact('assignment-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(assignmentService.update({ ...addSupReq, version: 1, idempotencyKey: crypto.randomUUID() })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await login('hr@example.test')
    await expect(assignmentService.detail('assignment-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Live AuthClient GET/PUT detail, impact, update validation (as bm actor matching ownership/audit actor)
    const bm = await login('branch.manager@example.test')
    const putReq = { ...addSupReq, version: 1, idempotencyKey: crypto.randomUUID() }
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/impact')) return new Response(JSON.stringify({ success: true, data: { ...impact, ownerId: bm.id } }), { status: 200 })
      if (init?.method === 'PUT') return new Response(JSON.stringify({ success: true, data: { detail: { ...addedSup.detail, ownerId: bm.id, impact: { ...addedSup.detail.impact, ownerId: bm.id } }, replayed: false } }), { status: 200 })
      return new Response(JSON.stringify({ success: true, data: { ...fsDetail, ownerId: bm.id, impact: { ...fsDetail.impact, ownerId: bm.id } } }), { status: 200 })
    })
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapAssignmentImpact(await liveClient.organization('/assignments/assignment-1/impact', 'GET'), bm, 'assignment-1').assignmentId).toBe('assignment-1')
    expect(mapAssignmentDetail(await liveClient.organization('/assignments/assignment-1', 'GET'), bm, 'assignment-1').record.id).toBe('assignment-1')
    expect(mapAssignmentUpdated(await liveClient.organization('/assignments/assignment-1', 'PUT', putReq), bm, putReq).detail.record.version).toBe(2)
    expect(sa.id).toBeTruthy()
  })
})
