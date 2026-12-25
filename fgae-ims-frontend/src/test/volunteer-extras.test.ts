import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { organizationKey } from '../mocks/organization-store'
import { volunteerExtrasService } from '../mocks/volunteer-extras'
import { volunteerExtrasCopy } from '../features/volunteers/extrasCopy'
import {
  canAccessMyAllowances,
  canDecideProjectRequests,
  canReadVolunteerProfilesOrRequests,
  mapMyAllowancesDto,
  mapProjectRequestsDto,
  mapVolunteerProfilesDto,
  validateApproveProjectRequest,
  validateMyAllowanceInput,
  validateRejectProjectRequest,
} from '../services/contracts/volunteer-extras'

const EXTRAS_KEY = 'fgae.synthetic.volunteer-extras.v1'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})

beforeEach(() => {
  localStorage.removeItem(organizationKey)
  localStorage.removeItem(EXTRAS_KEY)
})

afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('Batch 6 volunteer extras (VOL-ALLOW-01, VOL-PROJ-01, VOL-PROF-01)', () => {
  it('enforces origin/Dev permissions across all 10 roles', async () => {
    await expect(volunteerExtrasService.loadMyAllowances()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(volunteerExtrasService.loadProjectRequests()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(volunteerExtrasService.loadProfiles()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const admin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      const isSelfVolunteer = acc.grants.some(g => g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === acc.id)
      const isReader = acc.grants.some(g => ['AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'FIELD_SUPERVISOR', 'HR'].includes(g.role))
      const isSupervisor = acc.grants.some(g => g.role === 'FIELD_SUPERVISOR')

      expect(canAccessMyAllowances(acc)).toBe(ready && (admin || isSelfVolunteer))
      expect(canReadVolunteerProfilesOrRequests(acc)).toBe(ready && (admin || isReader))
      expect(canDecideProjectRequests(acc)).toBe(ready && (admin || isSupervisor))
    }

    await login('finance.officer@example.test')
    await expect(volunteerExtrasService.loadMyAllowances()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(volunteerExtrasService.loadProjectRequests()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(volunteerExtrasService.loadProfiles()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('VOL-ALLOW-01 validates, submits idempotently, and preserves review history', async () => {
    expect(validateMyAllowanceInput({ volunteerAssignmentId: '', amount: '100', currency: 'ETB', reason: 'Valid reason' })).toBe('errAssignment')
    expect(validateMyAllowanceInput({ volunteerAssignmentId: 'a1', amount: '0', currency: 'ETB', reason: 'Valid reason' })).toBe('errAmount')
    expect(validateMyAllowanceInput({ volunteerAssignmentId: 'a1', amount: '50', currency: 'ET', reason: 'Valid reason' })).toBe('errCurrency')
    expect(validateMyAllowanceInput({ volunteerAssignmentId: 'a1', amount: '50', currency: 'ETB', reason: 'No' })).toBe('errReason')
    expect(validateMyAllowanceInput({ volunteerAssignmentId: 'a1', amount: '50', currency: 'ETB', reason: 'Outreach transport' })).toBeNull()

    await login('volunteer@example.test')
    const initial = await volunteerExtrasService.loadMyAllowances()
    expect(initial.requests.length).toBeGreaterThanOrEqual(2)
    expect(initial.requests.find(r => r.id === 'synthetic-my-allow-2')?.reviews.length).toBe(2)
    expect(initial.assignments.length).toBeGreaterThan(0)

    const key = 'my-allow-submit-key-1'
    const assignmentId = initial.assignments[0]!.id
    const first = await volunteerExtrasService.submitMyAllowance({
      volunteerAssignmentId: assignmentId,
      amount: 175.5,
      currency: 'ETB',
      reason: 'Field transport allowance for youth session.',
      idempotencyKey: key,
    })
    expect(first.replayed).toBe(false)

    const replay = await volunteerExtrasService.submitMyAllowance({
      volunteerAssignmentId: assignmentId,
      amount: 175.5,
      currency: 'ETB',
      reason: 'Field transport allowance for youth session.',
      idempotencyKey: key,
    })
    expect(replay.replayed).toBe(true)
    expect(replay.id).toBe(first.id)

    await expect(
      volunteerExtrasService.submitMyAllowance({
        volunteerAssignmentId: assignmentId,
        amount: 999,
        currency: 'ETB',
        reason: 'Different amount same key.',
        idempotencyKey: key,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const after = await volunteerExtrasService.loadMyAllowances()
    const created = after.requests.find(r => r.id === first.id)
    expect(created?.status).toBe('SUBMITTED')
    expect(created?.amount).toBe(175.5)
  })

  it('VOL-PROJ-01 restricts decisions to supervisors/admins and validates approve/reject payloads', async () => {
    expect(validateApproveProjectRequest({ branchId: '', supervisorId: 's1', startDate: '2026-12-25', endDate: '' })).toBe('errBranch')
    expect(validateApproveProjectRequest({ branchId: 'b1', supervisorId: '', startDate: '2026-12-25', endDate: '' })).toBe('errSupervisor')
    expect(validateApproveProjectRequest({ branchId: 'b1', supervisorId: 's1', startDate: 'bad', endDate: '' })).toBe('errStartDate')
    expect(validateApproveProjectRequest({ branchId: 'b1', supervisorId: 's1', startDate: '2026-12-25', endDate: '2026-12-20' })).toBe('errEndDate')
    expect(validateRejectProjectRequest('   ')).toBe('errRejectReason')

    // Read-only roles cannot approve or reject
    for (const email of ['hr@example.test', 'area.manager@example.test', 'branch.manager@example.test', 'volunteer.manager@example.test']) {
      await login(email)
      const snap = await volunteerExtrasService.loadProjectRequests()
      expect(snap.canDecide).toBe(false)
      await expect(
        volunteerExtrasService.approveProjectRequest({
          id: 'synthetic-proj-req-1',
          branchId: snap.options.branches[0]?.id ?? 'b1',
          supervisorId: snap.options.supervisors[0]?.id ?? 's1',
          startDate: '2026-12-26',
          idempotencyKey: `deny-${email}`,
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(
        volunteerExtrasService.rejectProjectRequest({
          id: 'synthetic-proj-req-2',
          rejectionReason: 'Not allowed',
          idempotencyKey: `deny-rej-${email}`,
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await authService.signOut()
    }

    await login('field.supervisor@example.test')
    const snap = await volunteerExtrasService.loadProjectRequests()
    expect(snap.canDecide).toBe(true)
    const approved = await volunteerExtrasService.approveProjectRequest({
      id: 'synthetic-proj-req-1',
      branchId: snap.options.branches[0]!.id,
      supervisorId: snap.options.supervisors[0]!.id,
      startDate: '2026-12-26',
      endDate: '2027-01-15',
      idempotencyKey: 'sup-approve-1',
    })
    expect(approved.status).toBe('APPROVED')

    const rejected = await volunteerExtrasService.rejectProjectRequest({
      id: 'synthetic-proj-req-2',
      rejectionReason: 'Branch capacity is currently full for this quarter.',
      idempotencyKey: 'sup-reject-1',
    })
    expect(rejected.status).toBe('REJECTED')

    await expect(
      volunteerExtrasService.approveProjectRequest({
        id: 'synthetic-proj-req-1',
        branchId: snap.options.branches[0]!.id,
        supervisorId: snap.options.supervisors[0]!.id,
        startDate: '2026-12-26',
        idempotencyKey: 'sup-approve-dup',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const onlyRejected = await volunteerExtrasService.loadProjectRequests('REJECTED')
    expect(onlyRejected.requests).toHaveLength(1)
    expect(onlyRejected.requests[0]!.rejectionReason).toContain('Branch capacity')
  })

  it('VOL-PROF-01 filters unassigned volunteers, searches, and narrows by department/project', async () => {
    await login('volunteer.manager@example.test')
    const all = await volunteerExtrasService.loadProfiles()
    expect(all.profiles).toHaveLength(3)

    const unassigned = await volunteerExtrasService.loadProfiles({ unassignedOnly: true })
    expect(unassigned.profiles.length).toBeGreaterThanOrEqual(2)
    expect(unassigned.profiles.every(p => p.activeAssignmentCount === 0)).toBe(true)

    const bySearch = await volunteerExtrasService.loadProfiles({ search: 'selam' })
    expect(bySearch.profiles.map(p => p.fullName)).toEqual(['Selam Bekele'])

    const byDept = await volunteerExtrasService.loadProfiles({ departmentId: 'dept-youth' })
    expect(byDept.profiles.every(p => p.departmentId === 'dept-youth')).toBe(true)

    const byProject = await volunteerExtrasService.loadProfiles({ projectId: 'fictional-project-b' })
    expect(byProject.profiles.map(p => p.fullName)).toEqual(['Dawit Tadesse'])
  })

  it('preserves exact EN/AM copy key parity without Ethiopic full stops and maps live DTOs strictly', () => {
    expect(Object.keys(volunteerExtrasCopy.en).sort()).toEqual(Object.keys(volunteerExtrasCopy.am).sort())
    for (const val of Object.values(volunteerExtrasCopy.am)) {
      expect(val).not.toContain('።')
    }

    const vol = accounts.find(a => a.email === 'volunteer@example.test')!
    const mySnap = mapMyAllowancesDto(
      { items: [{ id: 'a1', startDate: '2026-12-01T00:00:00Z', project: { name: 'Health' }, branch: { name: 'Bole', code: 'BL' } }] },
      { items: [{ id: 'r1', volunteerAssignmentId: 'a1', amount: '150.25', currency: 'etb', reason: 'Transport', status: 'SUBMITTED', reviews: [] }] },
      vol,
    )
    expect(mySnap.assignments[0]!.branchName).toBe('Bole')
    expect(mySnap.requests[0]!.amount).toBe(150.25)
    expect(mySnap.requests[0]!.currency).toBe('ETB')

    const reqSnap = mapProjectRequestsDto(
      { items: [{ id: 'pr1', status: 'PENDING', project: { id: 'p1', name: 'P1' }, volunteer: { id: 'v1', fullName: 'Hanna', email: 'h@example.org' } }] },
      accounts[0]!,
    )
    expect(reqSnap.requests[0]!.volunteerName).toBe('Hanna')
    expect(reqSnap.canDecide).toBe(true)

    const profSnap = mapVolunteerProfilesDto(
      { items: [{ id: 'vp1', fullName: 'Abel', email: 'a@example.org', departmentId: 'd1', departmentName: 'Outreach', skills: ['Aid'], assignments: [] }] },
      accounts[0]!,
    )
    expect(profSnap.profiles[0]!.activeAssignmentCount).toBe(0)
    expect(() => mapMyAllowancesDto({ items: ['bad'] }, { items: [] }, vol)).toThrow()
    expect(() => mapProjectRequestsDto({ items: [null] }, accounts[0]!)).toThrow()
    expect(() => mapVolunteerProfilesDto({ items: [42] }, accounts[0]!)).toThrow()
  })
})
