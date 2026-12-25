import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { evaluationService } from '../mocks/evaluations'
import { organizationKey } from '../mocks/organization-store'
import { evaluationsCopy } from '../features/evaluations/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canReadAllEvaluations,
  canReadEvaluations,
  canReadMyTaskProgress,
  canSubmitEvaluation,
  mapEvaluations,
  mapEvaluationSaved,
  mapMyTaskProgress,
  validateSubmitEvaluationInput,
} from '../services/contracts/evaluations'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('TPROG-02, EVAL-01, and EVAL-02 permissions, versioning, and live mappers', () => {
  it('enforces ACTIVE and !mustChangePassword and exact origin/Dev role boundaries', async () => {
    await expect(evaluationService.listMyProgress()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(evaluationService.listEvaluations()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canReadMyTaskProgress(acc)).toBe(ready && (isAdmin || acc.grants.some(g => g.role === 'VOLUNTEER')))
      expect(canReadEvaluations(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => ['AREA_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR', 'VOLUNTEER'].includes(g.role))),
      )
      expect(canReadAllEvaluations(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => ['AREA_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR'].includes(g.role))),
      )
      expect(canSubmitEvaluation(acc, 'fictional-person-5')).toBe(
        ready && (isAdmin || (acc.grants.some(g => g.role === 'FIELD_SUPERVISOR') && acc.id === 'fictional-person-5')),
      )
    }

    for (const email of ['finance.officer@example.test', 'hr@example.test', 'member@example.test']) {
      await login(email)
      await expect(evaluationService.listEvaluations()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(evaluationService.listMyProgress()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('supports TPROG-02 own progress, EVAL-01 own vs scoped evaluations, and EVAL-02 versioned resubmission', async () => {
    await login('volunteer@example.test')
    const myProg = await evaluationService.listMyProgress()
    expect(myProg.submissions.length).toBeGreaterThanOrEqual(2)

    const myEvals = await evaluationService.listEvaluations()
    expect(myEvals.isOwnOnly).toBe(true)
    expect(myEvals.records.every(r => r.volunteerId === myProg.ownerId)).toBe(true)

    await expect(
      evaluationService.submitEvaluation({
        taskAssignmentId: 'synthetic-tassign-1',
        overallRating: 9,
        feedback: 'Self evaluation should be denied.',
        strengths: null,
        areasForImprovement: null,
        idempotencyKey: 'eval-self-deny',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    expect(() =>
      validateSubmitEvaluationInput({
        taskAssignmentId: 'synthetic-tassign-1',
        overallRating: 11,
        feedback: 'Too high rating score check.',
        strengths: null,
        areasForImprovement: null,
        idempotencyKey: 'eval-bad-rating',
      }),
    ).toThrow('VALIDATION')

    await login('field.supervisor@example.test')
    const ctx = await evaluationService.getAssignmentEvaluationContext('synthetic-tassign-1')
    expect(ctx.canSubmit).toBe(true)
    expect(ctx.evaluation?.status).toBe('RETURNED_FOR_REVISION')

    const revised = await evaluationService.submitEvaluation({
      taskAssignmentId: 'synthetic-tassign-1',
      overallRating: 9,
      feedback: 'Updated evaluation with final household visit completion figures included.',
      strengths: 'Outstanding consistency and thorough reporting.',
      areasForImprovement: 'Continue early escalation on rescheduled visits.',
      idempotencyKey: 'eval-rev-2',
    })
    expect(revised.replayed).toBe(false)
    expect(revised.evaluation.currentVersion).toBe(2)
    expect(revised.evaluation.status).toBe('PENDING_CONFIRMATION')
    expect(revised.evaluation.versions).toHaveLength(2)

    const replay = await evaluationService.submitEvaluation({
      taskAssignmentId: 'synthetic-tassign-1',
      overallRating: 9,
      feedback: 'Updated evaluation with final household visit completion figures included.',
      strengths: 'Outstanding consistency and thorough reporting.',
      areasForImprovement: 'Continue early escalation on rescheduled visits.',
      idempotencyKey: 'eval-rev-2',
    })
    expect(replay.replayed).toBe(true)

    // Cannot submit another version while PENDING_CONFIRMATION
    await expect(
      evaluationService.submitEvaluation({
        taskAssignmentId: 'synthetic-tassign-1',
        overallRating: 10,
        feedback: 'Overwrite while pending confirmation attempt.',
        strengths: null,
        areasForImprovement: null,
        idempotencyKey: 'eval-conflict-3',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('validates live mappers strictly and keeps EN/AM copy parity with zero Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const evalRecord = {
      id: 'eval-1',
      taskAssignmentId: 'ta-1',
      taskTitle: 'Outreach Task',
      projectId: 'proj-1',
      projectName: 'Project One',
      departmentName: 'Health',
      volunteerId: 'vol-1',
      volunteerName: 'Vol One',
      supervisorId: admin.id,
      supervisorName: admin.name,
      status: 'PENDING_CONFIRMATION' as const,
      currentVersion: 1,
      overallRating: 8,
      feedback: 'Thorough delivery and reliable communication.',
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
          data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', submissions: [] },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T09:00:00Z', isOwnOnly: false, records: [evalRecord] },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { evaluation: evalRecord, replayed: false } }), { status: 200 }),
      )
    const client = new AuthClient('/api', fetcher)
    expect(mapMyTaskProgress(await client.organization('/api/v1/task-progress/my', 'GET'), admin).submissions).toEqual([])
    expect(mapEvaluations(await client.organization('/api/v1/performance-evaluations', 'GET'), admin).records).toHaveLength(1)
    expect(mapEvaluationSaved(await client.organization('/api/v1/task-assignments/ta-1/evaluations', 'POST', { idempotencyKey: 'k1' }), admin).evaluation.id).toBe('eval-1')
    expect(() => mapEvaluationSaved({ evaluation: { ...evalRecord, secret: 'x' }, replayed: false }, admin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(evaluationsCopy.am).sort()).toEqual(Object.keys(evaluationsCopy.en).sort())
    expect(JSON.stringify(evaluationsCopy.am)).not.toContain('።')
  })
})
