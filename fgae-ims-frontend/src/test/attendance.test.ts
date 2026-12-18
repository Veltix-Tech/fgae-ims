import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { activityService } from '../mocks/activities'
import { assignmentService } from '../mocks/assignments'
import { attendanceService } from '../mocks/attendance'
import { facilityService } from '../mocks/facilities'
import { participantOverviewService } from '../mocks/participant-overview'
import { projectService } from '../mocks/projects'
import { accounts } from '../mocks/identities'
import { organizationKey } from '../mocks/organization-store'
import { attendanceCopy } from '../features/attendance/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  attendanceVerifyBlocked,
  canReadAttendance,
  canVerifyAttendanceRecord,
  mapAttendance,
  mapAttendanceVerified,
  validateVerifyAttendance,
} from '../services/contracts/attendance'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email = 'super.admin@example.test') => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('ATT-01 attendance history and supervisor verification', () => {
  it('enforces all 10 role permissions, PII/GPS exclusion and location-denied preservation', async () => {
    await expect(attendanceService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const readable = ready && acc.grants.some(g =>
        ['SUPER_ADMIN', 'FIELD_SUPERVISOR', 'VOLUNTEER', 'BRANCH_MANAGER', 'AREA_MANAGER', 'VOLUNTEER_MANAGER', 'PROJECT_MANAGER'].includes(g.role))
      expect(canReadAttendance(acc)).toBe(readable)
    }

    await login('super.admin@example.test')
    const sa = await attendanceService.load()
    expect(sa.variant).toBe('global')
    expect(sa.records).toHaveLength(2)
    const deniedRec = sa.records.find(r => r.id === 'attendance-1')!
    expect(deniedRec).toMatchObject({
      attendance: 'PRESENT',
      verification: 'PENDING',
      locationState: 'DENIED',
      canReview: true,
    })
    const serialized = JSON.stringify(sa.records)
    expect(serialized).not.toMatch(/email|phone|birthDate|latitude|longitude/)

    // Read-only managers see scoped records with canReview: false and are denied verify
    for (const [email, variant] of [
      ['branch.manager@example.test', 'branch'],
      ['area.manager@example.test', 'area'],
      ['volunteer.manager@example.test', 'volunteer_manager'],
      ['project.manager@example.test', 'project'],
      ['volunteer@example.test', 'volunteer'],
    ] as const) {
      await login(email)
      const snap = await attendanceService.load()
      expect(snap.variant).toBe(variant)
      expect(snap.records.every(r => r.canReview === false)).toBe(true)
      await expect(attendanceService.verify({
        id: 'attendance-1',
        version: 1,
        decision: 'VERIFIED',
        reason: 'Attempt unauthorized verify',
        idempotencyKey: crypto.randomUUID(),
      })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Field Supervisor sees attendance-2 (supervised) and cannot verify outside own assignments
    await login('field.supervisor@example.test')
    const fs = await attendanceService.load()
    expect(fs.variant).toBe('supervisor')
    expect(fs.records.map(r => r.id)).toEqual(['attendance-2'])
    await expect(attendanceService.verify({
      id: 'attendance-1',
      version: 1,
      decision: 'VERIFIED',
      reason: 'Outside assignment supervision',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // HR, Finance Officer, Member, first-login denied
    for (const email of ['hr@example.test', 'finance.officer@example.test', 'member@example.test', 'first.volunteer@example.test']) {
      await login(email)
      await expect(attendanceService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('completes J05 supervisor decisions, Super Admin override reasons, stale conflicts, replay and cross-module sync', async () => {
    // Super Admin override requires 5+ char reason even for Approve
    const sa = await login('super.admin@example.test')
    const saSnap = await attendanceService.load()
    const pendingItem = saSnap.records.find(r => r.id === 'attendance-1')!
    expect(attendanceVerifyBlocked({ decision: 'VERIFIED', reason: '' }, pendingItem, sa)).toBe('overrideReasonRequired')
    expect(attendanceVerifyBlocked({ decision: 'REJECTED', reason: 'no' }, pendingItem, sa)).toBe('reasonRequired')

    // Assign supervisor to assignment-1, then Supervisor rejects attendance-1 with reason and verifies cross-module counts
    await login('branch.manager@example.test')
    const d1 = await assignmentService.detail('assignment-1')
    await assignmentService.update({
      id: 'assignment-1',
      version: d1.record.version,
      facilityId: d1.record.facilityId,
      supervisorId: 'fictional-person-5',
      startDate: d1.record.startDate,
      endDate: d1.record.endDate,
      state: 'ACTIVE',
      conflictAcknowledged: false,
      reason: 'Assign Field Supervisor to oversee outreach clinic attendance',
      idempotencyKey: crypto.randomUUID(),
    })

    const fs = await login('field.supervisor@example.test')
    const fsSnap = await attendanceService.load()
    const target = fsSnap.records.find(r => r.id === 'attendance-1')!
    expect(target.canReview).toBe(true)
    expect(canVerifyAttendanceRecord(fs, target)).toBe(true)

    const rejectKey = crypto.randomUUID()
    const rejected = await attendanceService.verify({
      id: 'attendance-1',
      version: target.version,
      decision: 'REJECTED',
      reason: 'GPS permission was denied; sign-in sheet lacks supervisor countersignature.',
      idempotencyKey: rejectKey,
    })
    expect(rejected.replayed).toBe(false)
    expect(rejected.record).toMatchObject({
      id: 'attendance-1',
      verification: 'REJECTED',
      reviewedById: 'fictional-person-5',
      reviewedByName: 'Demo 6',
      canReview: false,
      overrideByAdmin: false,
    })

    // Cannot decide non-pending record; stale version also returns CONFLICT
    await expect(attendanceService.verify({
      id: 'attendance-1',
      version: rejected.record.version,
      decision: 'VERIFIED',
      reason: 'Cannot verify already rejected record directly',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(attendanceService.verify({
      id: 'attendance-1',
      version: target.version,
      decision: 'VERIFIED',
      reason: 'Stale reviewer attempt',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Replaying identical idempotency key returns original decision; mismatched payload fails CONFLICT
    const replay = await attendanceService.verify({
      id: 'attendance-1',
      version: target.version,
      decision: 'REJECTED',
      reason: 'GPS permission was denied; sign-in sheet lacks supervisor countersignature.',
      idempotencyKey: rejectKey,
    })
    expect(replay.replayed).toBe(true)
    await expect(attendanceService.verify({
      id: 'attendance-1',
      version: target.version,
      decision: 'REJECTED',
      reason: 'Changed rejection note',
      idempotencyKey: rejectKey,
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Rejected attendance is excluded from verified totals across Assignment, Activity, Branch Progress, Project, Facility & Volunteer Overview
    await login('super.admin@example.test')
    expect((await assignmentService.detail('assignment-1')).record).toMatchObject({
      submittedAttendance: 1,
      verifiedAttendance: 0,
      pendingAttendance: 0,
      rejectedAttendance: 1,
    })
    expect((await activityService.detail('synthetic-work-outreach')).impact).toMatchObject({
      submittedAttendance: 1,
      pendingAttendance: 0,
      verifiedAttendance: 0,
      rejectedAttendance: 1,
    })
    expect((await facilityService.impact('synthetic-facility-a1')).pendingAttendance).toBe(0)
    const projDetail = await projectService.detail('fictional-project-a')
    expect(projDetail.evidence.find(e => e.id === 'attendance-1')?.verification).toBe('REJECTED')
    expect(projDetail.record.summary.work.flatMap(w => w.attendance).filter(a => a.verification === 'PENDING')).toHaveLength(0)
    expect(projDetail.record.summary.work.flatMap(w => w.attendance).filter(a => a.verification === 'VERIFIED')).toHaveLength(1)
    await login('volunteer@example.test')
    expect((await participantOverviewService.load('volunteer')).overview.attendance.find(a => a.id === 'attendance-1')?.verification).toBe('REJECTED')

    // Super Admin approves a new pending attendance with mandatory admin override reason in fresh storage
    localStorage.clear()
    await login('super.admin@example.test')
    const adminApproved = await attendanceService.verify({
      id: 'attendance-1',
      version: 1,
      decision: 'VERIFIED',
      reason: 'Confirmed signed physical outreach roster during branch audit.',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(adminApproved.record).toMatchObject({
      verification: 'VERIFIED',
      overrideByAdmin: true,
      reviewedById: sa.id,
    })
    expect((await assignmentService.detail('assignment-1')).record.verifiedAttendance).toBe(1)

    // Storage failure rolls back cleanly
    const beforeStorage = localStorage.getItem(organizationKey)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(attendanceService.verify({
      id: 'attendance-1',
      version: adminApproved.record.version,
      decision: 'VERIFIED',
      reason: 'Should fail before write',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'CONFLICT' })
    spy.mockRestore()
    expect(localStorage.getItem(organizationKey)).toBe(beforeStorage)

    // Live AuthClient PATCH /volunteer-attendance/{id}/verify & GET /volunteer-attendance
    const liveReq = { id: 'attendance-1', version: 1, decision: 'VERIFIED' as const, reason: 'Confirmed signed physical outreach roster during branch audit.', idempotencyKey: crypto.randomUUID() }
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ success: true, data: { record: adminApproved.record, snapshot: adminApproved.snapshot, replayed: false } }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: true, data: adminApproved.snapshot }), { status: 200 })
    })
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapAttendance(await liveClient.organization('/volunteer-attendance', 'GET'), sa).records).toHaveLength(2)
    expect(mapAttendanceVerified(await liveClient.organization('/volunteer-attendance/attendance-1/verify', 'PATCH', liveReq), sa, liveReq).record.verification).toBe('VERIFIED')
    expect(fetcher).toHaveBeenLastCalledWith('/api/volunteer-attendance/attendance-1/verify', expect.objectContaining({ method: 'PATCH', headers: expect.objectContaining({ 'Idempotency-Key': liveReq.idempotencyKey }) }))
    expect(() => validateVerifyAttendance({ ...liveReq, decision: 'REJECTED', reason: 'no' })).toThrow()
    expect(() => mapAttendance({ ...adminApproved.snapshot, ownerId: 'foreign' }, sa)).toThrow()
  })

  it('maintains EN/AM attendanceCopy key parity without Ethiopic full stops', () => {
    const enKeys = Object.keys(attendanceCopy.en).sort()
    const amKeys = Object.keys(attendanceCopy.am).sort()
    expect(amKeys).toEqual(enKeys)
    for (const v of Object.values(attendanceCopy.am)) {
      expect(v.trim().length).toBeGreaterThan(0)
      expect(v).not.toContain('።')
    }
  })
})
