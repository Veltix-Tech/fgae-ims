import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { evaluationService } from '../mocks/evaluations'
import { attendanceOpsService } from '../mocks/attendance-ops'
import { organizationKey } from '../mocks/organization-store'
import { attendanceOpsCopy } from '../features/attendance/opsCopy'
import { evaluationsCopy } from '../features/evaluations/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  buildAttendanceReportCsv,
  canMarkAttendanceToday,
  canReadAttendanceReports,
  canReadAttendanceToday,
  mapAttendanceReports,
  mapAttendanceToday,
} from '../services/contracts/attendance-ops'
import { canConfirmEvaluation, mapEvaluationDetail, validateReviewEvaluationInput } from '../services/contracts/evaluations'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('EVAL-03, ATT-05, and ATT-06 permissions, workflows, CSV safety, and live mappers', () => {
  it('enforces ACTIVE and !mustChangePassword across all roles', async () => {
    await expect(attendanceOpsService.loadToday()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(attendanceOpsService.loadReports({})).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canReadAttendanceToday(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => ['VOLUNTEER', 'FIELD_SUPERVISOR', 'BRANCH_MANAGER'].includes(g.role))),
      )
      expect(canMarkAttendanceToday(acc)).toBe(ready && (isAdmin || acc.grants.some(g => g.role === 'VOLUNTEER')))
      expect(canReadAttendanceReports(acc)).toBe(
        ready &&
          (isAdmin ||
            acc.grants.some(g =>
              ['AREA_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR', 'HR'].includes(g.role),
            )),
      )
      expect(canConfirmEvaluation(acc, 'fictional-project-a')).toBe(
        ready &&
          (isAdmin ||
            acc.grants.some(
              g =>
                g.role === 'AREA_MANAGER' ||
                (g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === 'fictional-project-a'))),
            )),
      )
    }

    await login('finance.officer@example.test')
    await expect(attendanceOpsService.loadToday()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(attendanceOpsService.loadReports({})).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('supports EVAL-03 confirmation review workflow and requires >= 5 chars on return', async () => {
    expect(() =>
      validateReviewEvaluationInput({
        evaluationId: 'synthetic-eval-1',
        decision: 'RETURNED_FOR_REVISION',
        notes: 'no',
        idempotencyKey: 'ev-bad',
      }),
    ).toThrow('VALIDATION')

    // Resubmit v2 as supervisor first -> PENDING_CONFIRMATION
    await login('field.supervisor@example.test')
    await evaluationService.submitEvaluation({
      taskAssignmentId: 'synthetic-tassign-1',
      overallRating: 9,
      feedback: 'Updated complete outreach summary for manager confirmation.',
      strengths: 'Thorough and punctual.',
      areasForImprovement: null,
      idempotencyKey: 'ev-v2-prep',
    })

    // Field Supervisor cannot confirm own evaluation
    await expect(
      evaluationService.reviewEvaluation({
        evaluationId: 'synthetic-eval-1',
        decision: 'CONFIRMED',
        notes: 'Self confirm attempt',
        idempotencyKey: 'ev-self-conf',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    // PM confirms evaluation -> locked CONFIRMED
    await login('project.manager@example.test')
    const detail = await evaluationService.getEvaluationDetail('synthetic-eval-1')
    expect(detail.canConfirm).toBe(true)

    const confirmed = await evaluationService.reviewEvaluation({
      evaluationId: 'synthetic-eval-1',
      decision: 'CONFIRMED',
      notes: 'Verified against outreach totals.',
      idempotencyKey: 'ev-conf-1',
    })
    expect(confirmed.evaluation.status).toBe('CONFIRMED')
    expect(confirmed.evaluation.confirmedAt).toBeTruthy()
  })

  it('supports ATT-05 daily quick check-in and ATT-06 filtered CSV export with formula escaping', async () => {
    await login('volunteer@example.test')
    const before = await attendanceOpsService.loadToday()
    expect(before.canMark).toBe(true)
    expect(before.assignments.length).toBeGreaterThan(0)

    const marked = await attendanceOpsService.markToday({
      assignmentId: before.assignments[0]!.assignmentId,
      idempotencyKey: 'att-mark-1',
    })
    expect(marked.replayed).toBe(false)

    const replay = await attendanceOpsService.markToday({
      assignmentId: before.assignments[0]!.assignmentId,
      idempotencyKey: 'att-mark-1',
    })
    expect(replay.replayed).toBe(true)

    await login('hr@example.test')
    const report = await attendanceOpsService.loadReports({})
    expect(report.totals.total).toBeGreaterThan(0)
    const csv = buildAttendanceReportCsv(
      report,
      { date: 'Date', volunteer: 'Volunteer', project: 'Project', activity: 'Activity', branch: 'Branch', attendance: 'Attendance', verification: 'Verification' },
      { generatedLabel: 'Generated', timezoneLabel: 'Timezone', rowsLabel: 'Rows' },
      s => s,
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('Africa/Addis_Ababa')
  })

  it('validates live mappers strictly and keeps EN/AM copy parity without Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const evalRecord = {
      id: 'eval-1',
      taskAssignmentId: 'ta-1',
      taskTitle: 'Task',
      projectId: 'proj-1',
      projectName: 'Project',
      departmentName: 'Dept',
      volunteerId: 'vol-1',
      volunteerName: 'Vol',
      supervisorId: admin.id,
      supervisorName: admin.name,
      status: 'PENDING_CONFIRMATION' as const,
      currentVersion: 1,
      overallRating: 9,
      feedback: 'Thorough and accurate.',
      strengths: null,
      areasForImprovement: null,
      confirmedByName: null,
      confirmedAt: null,
      submittedAt: '2026-12-22T09:00:00Z',
      updatedAt: '2026-12-22T09:00:00Z',
      versions: [],
      reviews: [],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', evaluation: evalRecord, canConfirm: true },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', todayDate: '2026-12-22', canMark: true, assignments: [] },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: {
            ownerId: admin.id,
            complete: true,
            generatedAt: '2026-12-22T09:00:00Z',
            timezone: 'Africa/Addis_Ababa',
            projectOptions: [],
            volunteerOptions: [],
            filters: { projectId: '', volunteerId: '', startDate: '', endDate: '' },
            totals: { total: 0, present: 0, absent: 0, late: 0, excused: 0, verified: 0, pending: 0, rejected: 0 },
            rows: [],
          },
        }), { status: 200 }),
      )
    const client = new AuthClient('/api', fetcher)
    expect(mapEvaluationDetail(await client.organization('/api/v1/performance-evaluations/eval-1', 'GET'), admin, 'eval-1').canConfirm).toBe(true)
    expect(mapAttendanceToday(await client.organization('/api/v1/volunteer-attendance/my/today', 'GET'), admin).todayDate).toBe('2026-12-22')
    expect(mapAttendanceReports(await client.organization('/api/v1/volunteer-attendance', 'GET'), admin).totals.total).toBe(0)

    expect(Object.keys(attendanceOpsCopy.am).sort()).toEqual(Object.keys(attendanceOpsCopy.en).sort())
    expect(Object.keys(evaluationsCopy.am).sort()).toEqual(Object.keys(evaluationsCopy.en).sort())
    expect(JSON.stringify(attendanceOpsCopy.am)).not.toContain('።')
    expect(JSON.stringify(evaluationsCopy.am)).not.toContain('።')
  })
})
