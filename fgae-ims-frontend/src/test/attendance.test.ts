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
  attendanceCorrectBlocked,
  attendanceSubmitBlocked,
  attendanceVerifyBlocked,
  canEditAttendanceRecord,
  canReadAttendance,
  canSubmitAttendance,
  canVerifyAttendanceRecord,
  mapAttendance,
  mapAttendanceCorrected,
  mapAttendanceDetail,
  mapAttendanceSubmissionContext,
  mapAttendanceSubmitted,
  mapAttendanceVerified,
  validateCorrectAttendance,
  validateSubmitAttendance,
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

describe('ATT-02, ATT-03 and ATT-04 attendance submission, detail and correction', () => {
  it('enforces submit/edit permissions, time/date bounds, denied-location notes, duplicates and PII exclusion', async () => {
    await expect(attendanceService.submissionContext()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const submittable = ready && acc.grants.some(g => g.role === 'SUPER_ADMIN' || (g.role === 'VOLUNTEER' && g.scope.kind === 'self' && g.scope.id === acc.id))
      expect(canSubmitAttendance(acc)).toBe(submittable)
    }

    // Non-volunteer roles cannot open ATT-02 or submit
    for (const email of ['field.supervisor@example.test', 'branch.manager@example.test', 'area.manager@example.test', 'hr@example.test', 'finance.officer@example.test', 'member@example.test']) {
      await login(email)
      await expect(attendanceService.submissionContext()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(attendanceService.submit({
        assignmentId: 'assignment-1',
        date: '2026-11-18',
        attendance: 'PRESENT',
        checkInTime: '08:30',
        checkOutTime: '12:30',
        evidence: false,
        evidenceLabel: null,
        locationState: 'NOT_REQUESTED',
        locationNote: null,
        notes: 'Unauthorized',
        idempotencyKey: crypto.randomUUID(),
      })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    // Branch Manager cannot edit Volunteer's record on ATT-04
    await login('branch.manager@example.test')
    const bmDetail = await attendanceService.detail('attendance-1')
    expect(bmDetail.canEdit).toBe(false)
    await expect(attendanceService.update({
      id: 'attendance-1',
      version: bmDetail.record.version,
      date: '2026-11-17',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '13:00',
      evidence: true,
      evidenceLabel: 'Sheet',
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: 'Manager override attempt',
      correctionReason: '',
      verifiedCorrectionConfirmed: false,
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // Volunteer submission validation checks
    const vol = await login('volunteer@example.test')
    const ctx = await attendanceService.submissionContext()
    expect(ctx.assignments.map(a => a.id)).toEqual(['assignment-1'])
    const a1 = ctx.assignments[0]!
    expect(attendanceSubmitBlocked({
      assignmentId: 'assignment-1',
      date: '2026-11-17',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: false,
      evidenceLabel: null,
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: '',
    }, a1, vol)).toBe('duplicateDate')
    expect(attendanceSubmitBlocked({
      assignmentId: 'assignment-1',
      date: '2026-11-30',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: false,
      evidenceLabel: null,
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: '',
    }, a1, vol)).toBe('dateBounds')
    expect(attendanceSubmitBlocked({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '13:00',
      checkOutTime: '12:00',
      evidence: false,
      evidenceLabel: null,
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: '',
    }, a1, vol)).toBe('invalidTimes')
    expect(attendanceSubmitBlocked({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'ABSENT',
      checkInTime: null,
      checkOutTime: null,
      evidence: false,
      evidenceLabel: null,
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: 'no',
    }, a1, vol)).toBe('absentReasonRequired')
    expect(attendanceSubmitBlocked({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: false,
      evidenceLabel: null,
      locationState: 'DENIED',
      locationNote: 'no',
      notes: '',
    }, a1, vol)).toBe('locationNoteRequired')
    expect(() => validateSubmitAttendance({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: false,
      evidenceLabel: null,
      locationState: 'CAPTURED',
      locationNote: null,
      notes: '',
      latitude: 9.03,
      idempotencyKey: 'k1',
    } as never)).toThrow()
  })

  it('completes J05 submit -> reject -> correct/resubmit -> approve -> verified correction with live validators', async () => {
    localStorage.clear()
    await login('branch.manager@example.test')
    const dAssign = await assignmentService.detail('assignment-1')
    await assignmentService.update({
      id: 'assignment-1',
      version: dAssign.record.version,
      facilityId: dAssign.record.facilityId,
      supervisorId: 'fictional-person-5',
      startDate: dAssign.record.startDate,
      endDate: dAssign.record.endDate,
      state: 'ACTIVE',
      conflictAcknowledged: false,
      reason: 'Assign Field Supervisor before J05 attendance lifecycle test',
      idempotencyKey: crypto.randomUUID(),
    })

    // 1. Volunteer submits new entry with DENIED location + note + evidence and verifies idempotent replay
    const vol = await login('volunteer@example.test')
    const submitKey = crypto.randomUUID()
    const submitted = await attendanceService.submit({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Morning household outreach visits.',
      idempotencyKey: submitKey,
    })
    expect(submitted.replayed).toBe(false)
    expect(submitted.record).toMatchObject({ verification: 'PENDING', version: 1, locationState: 'DENIED' })
    const submitReplay = await attendanceService.submit({
      assignmentId: 'assignment-1',
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '12:30',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Morning household outreach visits.',
      idempotencyKey: submitKey,
    })
    expect(submitReplay.replayed).toBe(true)

    // 2. Field Supervisor views detail ATT-03 and rejects with reason
    await login('field.supervisor@example.test')
    const fsDetail = await attendanceService.detail(submitted.record.id)
    expect(fsDetail.record.canReview).toBe(true)
    const rejected = await attendanceService.verify({
      id: submitted.record.id,
      version: fsDetail.record.version,
      decision: 'REJECTED',
      reason: 'Clarify outreach zone and end time.',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(rejected.record.verification).toBe('REJECTED')

    // 3. Volunteer views ATT-03, fixes hours/notes via ATT-04 RESUBMIT -> PENDING keeping full audit history
    await login('volunteer@example.test')
    const volDetail = await attendanceService.detail(submitted.record.id)
    expect(canEditAttendanceRecord(vol, volDetail.record)).toBe(true)
    expect(attendanceCorrectBlocked({
      id: volDetail.record.id,
      version: volDetail.record.version,
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '13:00',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Added outreach zone 4 details.',
      correctionReason: 'no',
      verifiedCorrectionConfirmed: false,
    }, volDetail.record, { startDate: volDetail.startDate, endDate: volDetail.endDate, existingDates: volDetail.existingDates, identity: vol })).toBe('correctionReasonRequired')

    const resubmitted = await attendanceService.update({
      id: volDetail.record.id,
      version: volDetail.record.version,
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '13:00',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Added outreach zone 4 details.',
      correctionReason: 'Updated checkout time to 13:00 and added zone details.',
      verifiedCorrectionConfirmed: false,
      idempotencyKey: crypto.randomUUID(),
    })
    expect(resubmitted.record.verification).toBe('PENDING')
    expect(resubmitted.record.reviewedById).toBeNull()
    expect(resubmitted.record.history.map(h => h.action)).toEqual(['SUBMIT', 'REJECT', 'RESUBMIT'])

    // 4. Field Supervisor approves resubmitted record
    await login('field.supervisor@example.test')
    const approved = await attendanceService.verify({
      id: resubmitted.record.id,
      version: resubmitted.record.version,
      decision: 'VERIFIED',
      reason: 'Approved after correction.',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(approved.record.verification).toBe('VERIFIED')

    // 5. Volunteer correcting an approved record requires explicit confirmation and returns status to PENDING
    await login('volunteer@example.test')
    const approvedDetail = await attendanceService.detail(approved.record.id)
    expect(attendanceCorrectBlocked({
      id: approvedDetail.record.id,
      version: approvedDetail.record.version,
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '13:15',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Added outreach zone 4 details.',
      correctionReason: 'Corrected afternoon checkout time.',
      verifiedCorrectionConfirmed: false,
    }, approvedDetail.record, { startDate: approvedDetail.startDate, endDate: approvedDetail.endDate, existingDates: approvedDetail.existingDates, identity: vol })).toBe('verifiedConfirmRequired')

    const correctedApproved = await attendanceService.update({
      id: approvedDetail.record.id,
      version: approvedDetail.record.version,
      date: '2026-11-18',
      attendance: 'PRESENT',
      checkInTime: '08:30',
      checkOutTime: '13:15',
      evidence: true,
      evidenceLabel: 'outreach-sheet.pdf',
      locationState: 'DENIED',
      locationNote: 'Location permission declined; paper sheet countersigned.',
      notes: 'Added outreach zone 4 details.',
      correctionReason: 'Corrected afternoon checkout time to 13:15.',
      verifiedCorrectionConfirmed: true,
      idempotencyKey: crypto.randomUUID(),
    })
    expect(correctedApproved.record.verification).toBe('PENDING')
    expect(correctedApproved.record.history.map(h => h.action)).toEqual(['SUBMIT', 'REJECT', 'RESUBMIT', 'VERIFY', 'CORRECT'])

    // Storage rollback safety + live response mapper validation
    const beforeStorage = localStorage.getItem(organizationKey)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(attendanceService.submit({
      assignmentId: 'assignment-1',
      date: '2026-11-19',
      attendance: 'ABSENT',
      checkInTime: null,
      checkOutTime: null,
      evidence: false,
      evidenceLabel: null,
      locationState: 'NOT_REQUESTED',
      locationNote: null,
      notes: 'Medical leave approved in advance.',
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    spy.mockRestore()
    expect(localStorage.getItem(organizationKey)).toBe(beforeStorage)

    const ctxObj = await attendanceService.submissionContext()
    expect(mapAttendanceSubmissionContext(ctxObj, vol).assignments).toHaveLength(1)
    expect(mapAttendanceDetail(await attendanceService.detail(correctedApproved.record.id), vol, correctedApproved.record.id).canEdit).toBe(true)
    const liveFetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return new Response(JSON.stringify({ success: true, data: { record: submitted.record, snapshot: submitted.snapshot, replayed: false } }), { status: 200 })
      return new Response(JSON.stringify({ success: true, data: { record: correctedApproved.record, snapshot: correctedApproved.snapshot, replayed: false } }), { status: 200 })
    })
    const liveClient = new AuthClient('/api', liveFetcher as unknown as typeof fetch)
    const postReq = { assignmentId: 'assignment-1', date: '2026-11-18', attendance: 'PRESENT' as const, checkInTime: '08:30', checkOutTime: '12:30', evidence: true, evidenceLabel: 'outreach-sheet.pdf', locationState: 'DENIED' as const, locationNote: 'Location permission declined; paper sheet countersigned.', notes: 'Morning household outreach visits.', idempotencyKey: crypto.randomUUID() }
    expect(mapAttendanceSubmitted(await liveClient.organization('/volunteer-attendance', 'POST', postReq), vol, postReq).record.id).toBe(submitted.record.id)
    const putReq = { id: correctedApproved.record.id, version: approvedDetail.record.version, date: '2026-11-18', attendance: 'PRESENT' as const, checkInTime: '08:30', checkOutTime: '13:15', evidence: true, evidenceLabel: 'outreach-sheet.pdf', locationState: 'DENIED' as const, locationNote: 'Location permission declined; paper sheet countersigned.', notes: 'Added outreach zone 4 details.', correctionReason: 'Corrected afternoon checkout time to 13:15.', verifiedCorrectionConfirmed: true, idempotencyKey: crypto.randomUUID() }
    expect(mapAttendanceCorrected(await liveClient.organization(`/volunteer-attendance/${correctedApproved.record.id}`, 'PUT', putReq), vol, putReq).record.verification).toBe('PENDING')
    expect(() => validateCorrectAttendance({ ...putReq, notes: 'x', attendance: 'ABSENT' })).toThrow()
  })
})
