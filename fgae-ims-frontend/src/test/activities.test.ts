import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { activityService } from '../mocks/activities'
import { areaService } from '../mocks/areas'
import { branchService } from '../mocks/branches'
import { projectService } from '../mocks/projects'
import { managerOverviewService } from '../mocks/manager-overview'
import { accounts } from '../mocks/identities'
import { activityCopy } from '../features/activities/copy'
import {
  activityEditBlocked,
  activityValues,
  branchAllocationBlocked,
  canAllocateActivity,
  canAllocateAreaId,
  canCreateActivity,
  canEditActivity,
  canReadActivities,
  canReadBranchProgress,
  mapActivities,
  mapActivityCreated,
  mapActivityDetail,
  mapActivityImpact,
  mapActivityUpdated,
  mapBranchAllocated,
  mapBranchProgress,
  validateActivityEdit,
  validateActivityInput,
  validateBranchAllocation,
  type ActivityEditInput,
  type ActivityInput,
  type BranchAllocationInput,
} from '../services/contracts/activities'
import { AuthClient } from '../services/http/auth-client'

const files = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../mocks/registration-store', () => ({
  readRegistrationItem: vi.fn(async (k: string) => files.get(k) ?? null),
  writeRegistrationItem: vi.fn(async (k: string, v: unknown) => files.set(k, v)),
  updateDraft: vi.fn(),
}))

beforeAll(() => vi.stubGlobal('crypto', webcrypto))
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  files.clear()
})

const login = (email = 'super.admin@example.test') =>
  authService.signIn({ email, password: 'Demo-only-2026!' })

const input = (patch: Partial<ActivityInput> = {}): ActivityInput => ({
  code: 'ACT-NEW-01',
  title: 'Mobile outreach clinic',
  purpose: 'Deliver preventive health counseling and referrals in target areas.',
  projectId: 'fictional-project-a',
  startDate: '2026-12-05',
  endDate: '2026-12-20',
  locationRequirement: 'Community clinic or accessible hall',
  skills: 'Health outreach, Amharic communication',
  expectedParticipants: 10,
  state: 'OPEN',
  allocations: [
    { areaId: 'fictional-area-a', target: 6, dueDate: '2026-12-18' },
    { areaId: 'fictional-area-b', target: 4, dueDate: '2026-12-20' },
  ],
  reason: 'Approved December outreach expansion',
  idempotencyKey: crypto.randomUUID(),
  ...patch,
})

const editFrom = (
  r: Awaited<ReturnType<typeof activityService.detail>>['record'],
  patch: Partial<ActivityEditInput> = {},
): ActivityEditInput => ({
  id: r.id,
  version: r.version,
  code: r.code,
  title: r.title,
  purpose: r.purpose,
  projectId: r.projectId,
  startDate: r.startDate,
  endDate: r.endDate,
  locationRequirement: r.locationRequirement,
  skills: r.skills,
  expectedParticipants: r.expectedParticipants,
  state: r.state,
  allocations: r.allocations.map(a => ({ areaId: a.areaId, target: a.target, dueDate: a.dueDate })),
  reason: 'Approved activity schedule adjustment',
  cancelAcknowledged: false,
  idempotencyKey: crypto.randomUUID(),
  ...patch,
})

describe('activities and area allocations (ACT-01..04 & ALLOC-01)', () => {
  it('enforces 10-role permissions cleanly and blocks unauthorized, temporary, or pending accounts', async () => {
    await expect(activityService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const email of ['hr@example.test', 'finance.officer@example.test', 'member@example.test', 'first.login@example.test', 'pending@example.test']) {
      await login(email)
      await expect(activityService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(activityService.detail('synthetic-work-outreach')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(activityService.create(input())).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    const sa = accounts.find(a => a.email === 'super.admin@example.test')!
    expect(canCreateActivity(sa)).toBe(true)
    expect(canEditActivity(sa)).toBe(true)
    expect(canReadActivities({ ...sa, mustChangePassword: true })).toBe(false)
    expect(canReadActivities({ ...sa, accountState: 'PENDING' })).toBe(false)

    await login('area.manager@example.test')
    const areaSnap = await activityService.load()
    expect(areaSnap.records.map(r => r.code)).toEqual(['ACT-OUTREACH-01', 'ACT-EDU-02', 'ACT-INFO-03', 'ACT-ORIENT-04'])
    expect(areaSnap.records.every(r => r.allocations.every(a => a.areaId === 'fictional-area-a'))).toBe(true)
    await expect(activityService.create(input())).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('branch.manager@example.test')
    const branchSnap = await activityService.load()
    expect(branchSnap.records.map(r => r.code)).toEqual(['ACT-OUTREACH-01', 'ACT-EDU-02', 'ACT-ORIENT-04'])

    await login('volunteer.manager@example.test')
    const vmSnap = await activityService.load()
    expect(vmSnap.records.map(r => r.code)).toEqual(['ACT-OUTREACH-01', 'ACT-EDU-02', 'ACT-ORIENT-04'])

    await login('project.manager@example.test')
    const pmSnap = await activityService.load()
    expect(pmSnap.records.map(r => r.code)).toEqual(['ACT-OUTREACH-01', 'ACT-EDU-02', 'ACT-INFO-03', 'ACT-ORIENT-04'])

    await login('field.supervisor@example.test')
    const fsSnap = await activityService.load()
    expect(fsSnap.records.map(r => r.code)).toEqual(['ACT-ORIENT-04'])

    await login('volunteer@example.test')
    const volSnap = await activityService.load()
    expect(volSnap.records.map(r => r.code)).toEqual(['ACT-OUTREACH-01', 'ACT-ORIENT-04'])
  })

  it('creates OPEN and DRAFT activities, respects draft visibility, and propagates OPEN allocations to managers, areas, and projects', async () => {
    const actor = await login()
    const beforeImpact = await areaService.impact('fictional-area-a')
    expect(beforeImpact.activeWork).toBe(3)
    const openReq = input({ code: ' act-pub-01 ', title: ' Published health day ', state: 'OPEN' })
    const draftReq = input({
      code: 'ACT-DRF-02',
      title: 'Draft standby activity',
      projectId: null,
      state: 'DRAFT',
      allocations: [{ areaId: 'fictional-area-a', target: 4, dueDate: '2026-12-10' }],
    })

    const createdOpen = await activityService.create(openReq)
    expect(createdOpen.replayed).toBe(false)
    expect(createdOpen.record).toMatchObject({
      code: 'ACT-PUB-01',
      title: 'Published health day',
      state: 'OPEN',
      version: 1,
    })
    expect(createdOpen.record.allocations).toHaveLength(2)
    expect(createdOpen.record.allocations.every(a => a.branchId === null && a.needsBranchAllocation && a.state === 'ASSIGNED')).toBe(true)
    expect(createdOpen.record.history[0]).toMatchObject({ actorId: actor.id, action: 'CREATE', reason: openReq.reason })

    await activityService.create(draftReq)
    expect((await activityService.load()).records.some(r => r.code === 'ACT-DRF-02')).toBe(true)

    const impact = await areaService.impact('fictional-area-a')
    expect(impact.activeWork).toBe(beforeImpact.activeWork + 1)

    const projDetail = await projectService.detail('fictional-project-a')
    expect(projDetail.record.summary.work.some(w => w.title === 'Published health day')).toBe(true)

    await login('area.manager@example.test')
    const areaActivities = await activityService.load()
    const published = areaActivities.records.find(r => r.code === 'ACT-PUB-01')
    expect(published?.allocations.map(a => a.areaId)).toEqual(['fictional-area-a'])
    expect(areaActivities.records.some(r => r.code === 'ACT-DRF-02')).toBe(false)

    const areaOverview = await managerOverviewService.load('area-manager')
    expect(areaOverview.overview.counts.work).toBe(5)
    expect(areaOverview.overview.counts.allocation).toBe(2)
    expect(areaOverview.overview.work.some(w => w.title === 'Published health day' && w.needsAllocation)).toBe(true)

    await login('project.manager@example.test')
    const pmActivities = await activityService.load()
    expect(pmActivities.records.some(r => r.code === 'ACT-PUB-01')).toBe(true)
    expect(pmActivities.records.some(r => r.code === 'ACT-DRF-02')).toBe(false)

    await login('branch.manager@example.test')
    const branchActivities = await activityService.load()
    expect(branchActivities.records.some(r => r.code === 'ACT-PUB-01')).toBe(false)
  })

  it('scopes ACT-03 details, assigned people and attendance without exposing PII or sibling scopes', async () => {
    await login()
    const adminDetail = await activityService.detail('synthetic-work-outreach')
    expect(adminDetail.people).toHaveLength(1)
    expect(Object.keys(adminDetail.people[0]!).sort()).toEqual(['allocationId', 'branchId', 'branchName', 'id', 'name', 'state', 'supervisorId', 'supervisorName'])
    expect(adminDetail.impact).toMatchObject({ activeAssignments: 1, submittedAttendance: 1, pendingAttendance: 1, verifiedAttendance: 0 })

    const created = (await activityService.create(input({ code: 'ACT-SCOPED', title: 'Multi area detail check' }))).record

    await login('area.manager@example.test')
    const areaDetail = await activityService.detail(created.id)
    expect(areaDetail.record.allocations.map(a => a.areaId)).toEqual(['fictional-area-a'])
    expect(areaDetail.branches.every(b => b.areaId === 'fictional-area-a')).toBe(true)
    await expect(activityService.detail('synthetic-work-outside')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('branch.manager@example.test')
    await expect(activityService.detail('synthetic-work-incoming')).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('volunteer@example.test')
    const volDetail = await activityService.detail('synthetic-work-outreach')
    expect(volDetail.people.every(p => p.id === 'fictional-person-7')).toBe(true)
    expect(volDetail.attendance).toHaveLength(1)
    await expect(activityService.detail('synthetic-work-education')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('enforces ACT-04 edit permissions, dependency guards, cancellation acknowledgment, optimistic conflicts and replays', async () => {
    const admin = await login()
    const outreach = await activityService.detail('synthetic-work-outreach')

    // Dependency blocks on active outreach activity (pending attendance + active assignment + branch placement + project lock)
    await expect(activityService.update(editFrom(outreach.record, { state: 'DRAFT' }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
    await expect(activityService.update(editFrom(outreach.record, { projectId: null }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
    await expect(activityService.update(editFrom(outreach.record, { allocations: [{ areaId: 'fictional-area-a', target: 2, dueDate: '2026-11-25' }] }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
    await expect(activityService.update(editFrom(outreach.record, { allocations: [{ areaId: 'fictional-area-a', target: 3, dueDate: '2026-11-24' }] }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
    await expect(activityService.update(editFrom(outreach.record, { state: 'COMPLETED' }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
    await expect(activityService.update(editFrom(outreach.record, { state: 'CANCELLED', cancelAcknowledged: true }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // No-op & metadata update + history diff
    await expect(activityService.update(editFrom(outreach.record))).rejects.toMatchObject({ code: 'VALIDATION' })
    const renamed = await activityService.update(editFrom(outreach.record, { title: 'Community outreach Q4', expectedParticipants: 5, reason: 'Updated Q4 participant target' }))
    expect(renamed.record).toMatchObject({ title: 'Community outreach Q4', version: 2, expectedParticipants: 5 })
    expect(renamed.record.history.at(-1)).toMatchObject({
      actorId: admin.id,
      action: 'UPDATE',
      before: { title: 'Community outreach', expectedParticipants: 3 },
      after: { title: 'Community outreach Q4', expectedParticipants: 5 },
    })

    // Non-admin roles cannot edit and see redacted before/after audit diffs on detail
    await login('area.manager@example.test')
    await expect(activityService.update(editFrom(renamed.record, { title: 'Unauthorized rename' }))).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const areaView = await activityService.detail('synthetic-work-outreach')
    expect(areaView.record.history.at(-1)?.before).toBeUndefined()
    expect(areaView.record.history.at(-1)?.after).toBeUndefined()

    // Lifecycle transitions + downstream cancel acknowledgment + replay after subsequent edits
    await login()
    const fresh = (await activityService.create(input({ code: 'ACT-EDIT-2', title: 'Cancellation flow activity' }))).record
    await activityService.allocate({
      activityId: fresh.id,
      version: fresh.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 4, dueDate: '2026-12-16' }],
      reason: 'Place area A work in branch A',
      idempotencyKey: crypto.randomUUID(),
    })
    const loadedFresh = (await activityService.detail(fresh.id)).record
    await expect(activityService.update(editFrom(loadedFresh, { state: 'CANCELLED', cancelAcknowledged: false }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    const cancelReq = editFrom(loadedFresh, { state: 'CANCELLED', cancelAcknowledged: true, reason: 'Programme shifted to Q1' })
    const cancelled = await activityService.update(cancelReq)
    expect(cancelled.record.state).toBe('CANCELLED')
    expect(cancelled.record.history.at(-1)?.action).toBe('CANCEL')

    const reopened = await activityService.update(editFrom(cancelled.record, { state: 'OPEN', reason: 'Funding restored for December' }))
    expect(reopened.record.history.at(-1)?.action).toBe('REOPEN')

    // Replay original cancellation receipt even after reopen incremented version
    const replayedCancel = await activityService.update(cancelReq)
    expect(replayedCancel.replayed).toBe(true)
    expect(replayedCancel.record.state).toBe('CANCELLED')
    expect(replayedCancel.record.version).toBe(cancelled.record.version)
    await expect(activityService.update({ ...cancelReq, reason: 'Tampered reason' })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(activityService.update(editFrom(cancelled.record, { title: 'Stale version' }))).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(activityService.update(editFrom(reopened.record, { code: 'ACT-EDU-02' }))).rejects.toMatchObject({ code: 'DUPLICATE' })
  })

  it('runs ALLOC-01 J04 end-to-end across Area Manager -> Branch Manager -> overviews and enforces impact checks', async () => {
    await login()
    const secondBranch = await branchService.create({
      areaId: 'fictional-area-a',
      name: 'East branch A',
      code: 'BR-A2',
      description: 'Second branch in Demo area A',
      reason: 'Expand Demo area A capacity',
      idempotencyKey: crypto.randomUUID(),
    })
    const secondBranchId = secondBranch.id

    const multi = (await activityService.create(input({ code: 'ACT-J04', title: 'J04 Multi-branch outreach', expectedParticipants: 10 }))).record

    // Branch Manager cannot allocate
    await login('branch.manager@example.test')
    await expect(activityService.allocate({
      activityId: multi.id,
      version: multi.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 4, dueDate: '2026-12-15' }],
      reason: 'Unauthorized branch allocate attempt',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Area Manager A allocates 6 places across 2 branches within parent bounds (and cannot touch Area B)
    const areaMgr = await login('area.manager@example.test')
    expect(canAllocateAreaId(areaMgr, 'fictional-area-a')).toBe(true)
    expect(canAllocateAreaId(areaMgr, 'fictional-area-b')).toBe(false)
    await expect(activityService.allocate({
      activityId: multi.id,
      version: multi.version,
      areaId: 'fictional-area-b',
      branches: [{ branchId: 'fictional-branch-b', target: 2, dueDate: '2026-12-18' }],
      reason: 'Cross-area allocate denied',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Exceeding parent target or dueDate rejected
    await expect(activityService.allocate({
      activityId: multi.id,
      version: multi.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 7, dueDate: '2026-12-15' }],
      reason: 'Over target capacity',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(activityService.allocate({
      activityId: multi.id,
      version: multi.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 3, dueDate: '2026-12-19' }],
      reason: 'Past parent area due date',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'VALIDATION' })

    const allocReq: BranchAllocationInput = {
      activityId: multi.id,
      version: multi.version,
      areaId: 'fictional-area-a',
      branches: [
        { branchId: 'fictional-branch-a', target: 4, dueDate: '2026-12-15' },
        { branchId: secondBranchId, target: 2, dueDate: '2026-12-18' },
      ],
      reason: 'Split Area A places between Demo branch A and East branch A',
      idempotencyKey: crypto.randomUUID(),
    }
    const allocated = await activityService.allocate(allocReq)
    expect(allocated.replayed).toBe(false)
    expect(allocated.record.version).toBe(2)
    expect(allocated.record.allocations[0]?.needsBranchAllocation).toBe(false)
    expect(allocated.record.allocations[0]?.branchAllocations).toHaveLength(2)
    expect(allocated.record.history.at(-1)).toMatchObject({ action: 'ALLOCATE', areaId: 'fictional-area-a' })

    // Area Manager overview no longer flags multi-branch item as needing allocation
    const areaOverview = await managerOverviewService.load('area-manager')
    expect(areaOverview.overview.counts.allocation).toBe(1)

    // Branch Manager A sees ONLY Demo branch A placement (target 4), not East branch A or Area B
    await login('branch.manager@example.test')
    const bmDetail = await activityService.detail(multi.id)
    expect(bmDetail.record.allocations).toHaveLength(1)
    expect(bmDetail.record.allocations[0]?.branchAllocations?.map(b => ({ branchId: b.branchId, target: b.target }))).toEqual([
      { branchId: 'fictional-branch-a', target: 4 },
    ])
    const bmOverview = await managerOverviewService.load('branch-manager')
    expect(bmOverview.overview.work.some(w => w.title === 'J04 Multi-branch outreach' && w.target === 4)).toBe(true)

    // Reallocation impact check: Area Manager CANNOT remove branch with active assignment or lower target < assigned on outreach
    await login('area.manager@example.test')
    const outreach = await activityService.detail('synthetic-work-outreach')
    await expect(activityService.allocate({
      activityId: 'synthetic-work-outreach',
      version: outreach.record.version,
      areaId: 'fictional-area-a',
      branches: [],
      reason: 'Try removing assigned branch',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    // Closed activity cannot be allocated
    await expect(activityService.allocate({
      activityId: 'synthetic-work-completed',
      version: 1,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 1, dueDate: '2026-11-12' }],
      reason: 'Allocate completed activity',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })
  })

  it('validates dates, allocation bounds, duplicates, and active area/project requirements', async () => {
    await login()
    const snap = await activityService.load()
    const context = { areas: snap.areas, projects: snap.projects }

    for (const patch of [
      { code: 'bad code!' },
      { title: 'A' },
      { purpose: 'abc' },
      { startDate: '2027-02-29' },
      { startDate: '2026-12-22', endDate: '2026-12-20' },
      { startDate: '2026-10-30' },
      { endDate: '2027-01-02' },
      { expectedParticipants: 0 },
      { expectedParticipants: 5 },
      { allocations: [{ areaId: 'fictional-area-a', target: 2, dueDate: '2026-12-25' }] },
      { allocations: [{ areaId: 'fictional-area-a', target: 2, dueDate: '2026-12-10' }, { areaId: 'fictional-area-a', target: 3, dueDate: '2026-12-12' }] },
      { allocations: [] },
      { reason: 'no' },
    ]) {
      expect(() => validateActivityInput(input(patch), context)).toThrow()
    }

    const archArea = await areaService.create({ code: 'ARCH-AREA', name: 'Archived area target', description: 'Soon archived', reason: 'Temporary test area', idempotencyKey: crypto.randomUUID() })
    const targetArea = archArea.snapshot.areas.find(a => a.id === archArea.id)!
    await areaService.update({ ...targetArea, state: 'ARCHIVED', reason: 'Archive unused test area', idempotencyKey: crypto.randomUUID() })

    await expect(
      activityService.create(input({ allocations: [{ areaId: targetArea.id, target: 4, dueDate: '2026-12-10' }] })),
    ).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    const closedProj = (await projectService.create({ code: 'DONE-P', name: 'Completed parent', description: 'Will complete', startDate: '2026-12-01', endDate: '2026-12-30', reason: 'Temp project', idempotencyKey: crypto.randomUUID() })).record
    await projectService.update({ ...closedProj, state: 'COMPLETED', reason: 'Complete empty temp project', idempotencyKey: crypto.randomUUID() })
    await expect(activityService.create(input({ projectId: closedProj.id }))).rejects.toMatchObject({ code: 'IMPACT_BLOCKED' })

    await expect(activityService.create(input({ code: 'ACT-OUTREACH-01' }))).rejects.toMatchObject({ code: 'DUPLICATE' })
    await expect(activityService.create(input({ title: 'community outreach' }))).rejects.toMatchObject({ code: 'DUPLICATE' })
    await branchService.load()
  })

  it('replays concurrent/idempotent creates, rejects mismatches, and fails closed on storage/abort/invalid DTOs and live endpoints', async () => {
    const actor = await login()
    const req = input({ code: 'IDEM-ACT-1', title: 'Idempotent Activity' })
    const pair = await Promise.all([activityService.create(req), activityService.create(req)])
    expect(pair.map(p => p.replayed).sort()).toEqual([false, true])
    expect(pair[0]?.record.id).toBe(pair[1]?.record.id)
    await expect(activityService.create({ ...req, title: 'Altered title' })).rejects.toMatchObject({ code: 'CONFLICT' })

    const beforeStorage = localStorage.getItem('fgae.synthetic.areas.v1')
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(activityService.create(input({ code: 'FAIL-ST', title: 'Storage test' }))).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    await expect(activityService.allocate({
      activityId: pair[0]!.record.id,
      version: 1,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 4, dueDate: '2026-12-15' }],
      reason: 'Storage rollback test',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    setSpy.mockRestore()
    expect(localStorage.getItem('fgae.synthetic.areas.v1')).toBe(beforeStorage)

    const controller = new AbortController()
    controller.abort()
    await expect(activityService.create(input({ code: 'ABRT-01', title: 'Aborted create' }), controller.signal)).rejects.toThrow()

    const snap = await activityService.load()
    expect(() => mapActivities({ ...snap, complete: false }, actor)).toThrow()
    expect(() => mapActivities({ ...snap, ownerId: 'someone-else' }, actor)).toThrow()
    const areaMgr = accounts.find(a => a.email === 'area.manager@example.test')!
    const outsideRec = snap.records.find(r => r.code === 'ACT-OUTSIDE-05')!
    expect(() => mapActivities({ ...snap, ownerId: areaMgr.id, records: [{ ...snap.records[0]!, state: 'DRAFT' as const }] }, areaMgr)).toThrow()
    expect(() => mapActivities({ ...snap, ownerId: areaMgr.id, records: [outsideRec] }, areaMgr)).toThrow()

    const created = pair[0]!
    expect(mapActivityCreated({ id: created.record.id, snapshot: created.snapshot, replayed: false }, actor, req).record.id).toBe(created.record.id)
    expect(() => mapActivityCreated({ id: created.record.id, snapshot: created.snapshot, replayed: false }, actor, { ...req, title: 'Mismatch' })).toThrow()

    // Direct contract & live AuthClient verification for detail / impact / update / allocate
    const detail = await activityService.detail(created.record.id)
    expect(() => mapActivityDetail({ ...detail, ownerId: 'wrong' }, actor, created.record.id)).toThrow()
    expect(() => mapActivityDetail({ ...detail, people: [{ ...detail.people[0], id: 'p1', name: 'P', allocationId: detail.record.allocations[0]!.id, branchId: null, branchName: null, supervisorId: null, supervisorName: null, state: 'ACTIVE', email: 'leak@example.test' }] }, actor, created.record.id)).toThrow()
    expect(() => mapActivityImpact({ ...detail.impact, pendingAttendance: 999 }, actor, created.record.id)).toThrow()
    expect(canAllocateActivity({ ...areaMgr, grants: [] })).toBe(false)
    expect(activityEditBlocked(activityValues(detail.record), activityValues({ ...detail.record, state: 'DRAFT' }), detail.impact, actor)).toBe('revertDraft')
    expect(branchAllocationBlocked({ activityId: detail.record.id, version: 1, areaId: 'fictional-area-a', branches: [], reason: 'Valid reason text', idempotencyKey: 'k' }, { state: 'COMPLETED' }, detail.impact, actor)).toBe('closedActivity')
    expect(() => validateActivityEdit({ ...editFrom(detail.record), version: 0 })).toThrow()
    expect(() => validateBranchAllocation({ activityId: detail.record.id, version: 1, areaId: 'fictional-area-a', branches: [{ branchId: 'fictional-branch-a', target: 0, dueDate: '2026-12-15' }], reason: 'Valid reason text', idempotencyKey: 'k' })).toThrow()

    const updateReq = editFrom(detail.record, { title: 'Live parity activity', reason: 'Prepare live parity test' })
    const updated = await activityService.update(updateReq)
    const allocInput: BranchAllocationInput = {
      activityId: updated.record.id,
      version: updated.record.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 4, dueDate: '2026-12-15' }],
      reason: 'Live allocate contract check',
      idempotencyKey: crypto.randomUUID(),
    }
    const allocAckDetail = await activityService.allocate(allocInput)

    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/impact')) return new Response(JSON.stringify({ success: true, data: detail.impact }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      if (url.endsWith('/allocate')) return new Response(JSON.stringify({ success: true, data: { detail: allocAckDetail.detail, replayed: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      if (init?.method === 'PUT') return new Response(JSON.stringify({ success: true, data: { detail: updated.detail, replayed: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      return new Response(JSON.stringify({ success: true, data: detail }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapActivityDetail(await liveClient.organization(`/activities/${created.record.id}`, 'GET'), actor, created.record.id).record.id).toBe(created.record.id)
    expect(mapActivityImpact(await liveClient.organization(`/activities/${created.record.id}/impact`, 'GET'), actor, created.record.id).activityId).toBe(created.record.id)
    expect(mapActivityUpdated(await liveClient.organization(`/activities/${created.record.id}`, 'PUT', updateReq), actor, updateReq).record.title).toBe('Live parity activity')
    expect(mapBranchAllocated(await liveClient.organization(`/activities/${updated.record.id}/allocate`, 'PUT', allocInput), actor, allocInput).record.version).toBe(allocInput.version + 1)
    expect(fetcher).toHaveBeenLastCalledWith(`/api/activities/${updated.record.id}/allocate`, expect.objectContaining({ method: 'PUT', headers: expect.objectContaining({ 'Idempotency-Key': allocInput.idempotencyKey }) }))
  })

  it('enforces ALLOC-02 branch progress permissions, live target/attendance totals and DTO invariants', async () => {
    const sa = await login()
    const created = (await activityService.create(input({ code: 'ACT-BP-01', title: 'Branch progress tracker', state: 'OPEN' }))).record
    await activityService.create(input({ code: 'ACT-BP-DRF', title: 'Draft hidden from area manager', state: 'DRAFT' }))

    const saProgress = await activityService.branchProgress()
    expect(saProgress.records.some(r => r.activityCode === 'ACT-BP-01' && r.needsBranchAllocation && r.unplacedTarget === 6)).toBe(true)
    expect(saProgress.records.some(r => r.activityCode === 'ACT-BP-DRF')).toBe(true)
    expect(canReadBranchProgress(sa)).toBe(true)

    await login('area.manager@example.test')
    const areaMgr = accounts.find(a => a.email === 'area.manager@example.test')!
    expect(canReadBranchProgress(areaMgr)).toBe(true)
    const amBefore = await activityService.branchProgress()
    expect(amBefore.records.every(r => r.areaId === 'fictional-area-a')).toBe(true)
    expect(amBefore.records.some(r => r.activityCode === 'ACT-BP-DRF')).toBe(false)

    // Partial allocation: place 2 of 6 places -> needsBranchAllocation false, unplacedTarget 4
    await activityService.allocate({
      activityId: created.id,
      version: created.version,
      areaId: 'fictional-area-a',
      branches: [{ branchId: 'fictional-branch-a', target: 2, dueDate: '2026-12-15' }],
      reason: 'Initial partial branch placement',
      idempotencyKey: crypto.randomUUID(),
    })

    const amAfter = await activityService.branchProgress()
    const row = amAfter.records.find(r => r.activityId === created.id)!
    expect(row).toMatchObject({
      areaTarget: 6,
      placedTarget: 2,
      unplacedTarget: 4,
      needsBranchAllocation: false,
      canAllocate: true,
    })
    expect(row.branches).toHaveLength(1)
    expect(row.branches[0]).toMatchObject({ branchId: 'fictional-branch-a', target: 2, assigned: 0 })

    // Verify outreach activity separates submitted vs verified attendance on ALLOC-02
    const outreachProg = amAfter.records.find(r => r.activityId === 'synthetic-work-outreach')!
    expect(outreachProg).toMatchObject({ assignedTotal: 1, submittedAttendance: 1, pendingAttendance: 1, verifiedAttendance: 0 })

    // Unauthorized roles denied
    for (const email of ['branch.manager@example.test', 'volunteer.manager@example.test', 'project.manager@example.test', 'field.supervisor@example.test', 'finance.officer@example.test', 'volunteer@example.test', 'hr@example.test', 'member@example.test']) {
      await login(email)
      await expect(activityService.branchProgress()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Reject tampered DTO totals & verify live AuthClient endpoint
    expect(() => mapBranchProgress({ ...amAfter, records: amAfter.records.map(r => r.activityId === created.id ? { ...r, unplacedTarget: 99 } : r) }, areaMgr)).toThrow()
    expect(() => mapBranchProgress({ ...saProgress, ownerId: 'wrong' }, sa)).toThrow()

    const fetcher = vi.fn(async () => new Response(JSON.stringify({ success: true, data: saProgress }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapBranchProgress(await liveClient.organization('/branch-progress', 'GET'), sa).records.length).toBe(saProgress.records.length)
  })

  it('maintains English and Amharic activityCopy key parity without Ethiopic full stops', () => {
    const enKeys = Object.keys(activityCopy.en).sort()
    const amKeys = Object.keys(activityCopy.am).sort()
    expect(amKeys).toEqual(enKeys)
    for (const v of Object.values(activityCopy.am)) {
      expect(v.trim().length).toBeGreaterThan(0)
      expect(v).not.toContain('።')
    }
  })
})
