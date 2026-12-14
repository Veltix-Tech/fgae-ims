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
  canCreateActivity,
  canReadActivities,
  mapActivities,
  mapActivityCreated,
  validateActivityInput,
  type ActivityInput,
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

describe('activities and area allocations (ACT-01 & ACT-02)', () => {
  it('enforces 10-role permissions cleanly and blocks unauthorized, temporary, or pending accounts', async () => {
    await expect(activityService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const email of ['hr@example.test', 'finance.officer@example.test', 'member@example.test', 'first.login@example.test', 'pending@example.test']) {
      await login(email)
      await expect(activityService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(activityService.create(input())).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    const sa = accounts.find(a => a.email === 'super.admin@example.test')!
    expect(canCreateActivity(sa)).toBe(true)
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

    const archArea = (await areaService.create({ code: 'ARCH-AREA', name: 'Archived area target', description: 'Soon archived', reason: 'Temporary test area', idempotencyKey: crypto.randomUUID() }))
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

  it('replays concurrent/idempotent creates, rejects mismatches, and fails closed on storage/abort/invalid DTOs', async () => {
    const actor = await login()
    const req = input({ code: 'IDEM-ACT-1', title: 'Idempotent Activity' })
    const pair = await Promise.all([activityService.create(req), activityService.create(req)])
    expect(pair.map(p => p.replayed).sort()).toEqual([false, true])
    expect(pair[0]?.record.id).toBe(pair[1]?.record.id)
    await expect(activityService.create({ ...req, title: 'Altered title' })).rejects.toMatchObject({ code: 'CONFLICT' })

    const beforeStorage = localStorage.getItem('fgae.synthetic.areas.v1')
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(activityService.create(input({ code: 'FAIL-ST', title: 'Storage test' }))).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    setSpy.mockRestore()
    expect(localStorage.getItem('fgae.synthetic.areas.v1')).toBe(beforeStorage)

    const controller = new AbortController()
    controller.abort()
    await expect(activityService.create(input({ code: 'ABRT-01', title: 'Aborted create' }), controller.signal)).rejects.toThrow()

    const snap = await activityService.load()
    expect(() => mapActivities({ ...snap, complete: false }, actor)).toThrow()
    expect(() => mapActivities({ ...snap, ownerId: 'someone-else' }, actor)).toThrow()
    const draftRec = { ...snap.records[0]!, state: 'DRAFT' as const }
    const areaMgr = accounts.find(a => a.email === 'area.manager@example.test')!
    const outsideRec = snap.records.find(r => r.code === 'ACT-OUTSIDE-05')!
    expect(() => mapActivities({ ...snap, ownerId: areaMgr.id, records: [draftRec] }, areaMgr)).toThrow()
    expect(() => mapActivities({ ...snap, ownerId: areaMgr.id, records: [outsideRec] }, areaMgr)).toThrow()

    const created = pair[0]!
    expect(mapActivityCreated({ id: created.record.id, snapshot: created.snapshot, replayed: false }, actor, req).record.id).toBe(created.record.id)
    expect(() => mapActivityCreated({ id: created.record.id, snapshot: created.snapshot, replayed: false }, actor, { ...req, title: 'Mismatch' })).toThrow()

    const fetcher = vi.fn(async () => new Response(JSON.stringify({ success: true, data: created.snapshot }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    const liveData = await liveClient.organization('/activities', 'GET')
    expect(mapActivities(liveData, actor).records.length).toBeGreaterThanOrEqual(6)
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
