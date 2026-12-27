import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { taskWorkflowService } from '../mocks/task-workflow'
import { organizationKey } from '../mocks/organization-store'
import { taskWorkflowCopy } from '../features/tasks/workflowCopy'
import { AuthClient } from '../services/http/auth-client'
import {
  canAssignTaskSupervisor,
  canAssignVolunteersToTask,
  canReadTaskWorkflow,
  canReviewTaskProgress,
  canSubmitTaskProgress,
  canUpdateTaskAssignmentStatus,
  mapTaskAssignmentSaved,
  mapTaskAssignments,
  mapTaskProgress,
  mapTaskProgressSaved,
  mapTaskSupervisorHistory,
  mapTaskSupervisorSaved,
  validateReviewTaskProgressInput,
  validateTaskProgressInput,
} from '../services/contracts/task-workflow'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('TASK-03, TASSIGN-01, and TPROG-01 permissions, workflow, and live mappers', () => {
  it('enforces ACTIVE and !mustChangePassword across all roles for task workflow', async () => {
    await expect(taskWorkflowService.listTaskAssignments()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    const readRoles = new Set(['AREA_MANAGER', 'PROJECT_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'FIELD_SUPERVISOR', 'HR', 'VOLUNTEER'])
    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canReadTaskWorkflow(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => readRoles.has(g.role) && ['global', 'area', 'branch', 'project', 'supervision', 'self'].includes(g.scope.kind))),
      )
      expect(canAssignTaskSupervisor(acc, 'fictional-project-a')).toBe(
        ready && (isAdmin || acc.grants.some(g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === 'fictional-project-a')))),
      )
      expect(canAssignVolunteersToTask(acc)).toBe(
        ready && (isAdmin || acc.grants.some(g => g.role === 'FIELD_SUPERVISOR' && ['global', 'area', 'branch', 'supervision'].includes(g.scope.kind))),
      )
      expect(canUpdateTaskAssignmentStatus(acc, 'fictional-person-7')).toBe(
        ready && (isAdmin || (acc.grants.some(g => g.role === 'VOLUNTEER') && acc.id === 'fictional-person-7')),
      )
      expect(canSubmitTaskProgress(acc, 'fictional-person-7')).toBe(
        ready && (isAdmin || (acc.grants.some(g => g.role === 'VOLUNTEER') && acc.id === 'fictional-person-7')),
      )
      expect(canReviewTaskProgress(acc, 'fictional-person-5')).toBe(
        ready && (isAdmin || (acc.grants.some(g => g.role === 'FIELD_SUPERVISOR') && acc.id === 'fictional-person-5')),
      )
    }

    for (const email of ['finance.officer@example.test', 'member@example.test']) {
      await login(email)
      await expect(taskWorkflowService.listTaskAssignments()).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(taskWorkflowService.listTaskSupervisors('synthetic-task-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(taskWorkflowService.listTaskProgress('synthetic-tassign-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('supports TASK-03 reassignment history with idempotency and PM scope check', async () => {
    await login('project.manager@example.test')
    const initial = await taskWorkflowService.listTaskSupervisors('synthetic-task-1')
    expect(initial.canAssign).toBe(true)
    const supId = initial.supervisorOptions[0]!.id

    const assigned = await taskWorkflowService.assignTaskSupervisor({
      taskId: 'synthetic-task-1',
      supervisorId: supId,
      notes: 'Confirmed handover note.',
      idempotencyKey: 'sup-assign-1',
    })
    expect(assigned.replayed).toBe(false)
    expect(assigned.record.status).toBe('ACTIVE')

    const replay = await taskWorkflowService.assignTaskSupervisor({
      taskId: 'synthetic-task-1',
      supervisorId: supId,
      notes: 'Confirmed handover note.',
      idempotencyKey: 'sup-assign-1',
    })
    expect(replay.replayed).toBe(true)

    const after = await taskWorkflowService.listTaskSupervisors('synthetic-task-1')
    expect(after.assignments.some(a => a.status === 'REASSIGNED')).toBe(true)
    expect(after.assignments.filter(a => a.status === 'ACTIVE')).toHaveLength(1)

    await expect(
      taskWorkflowService.assignTaskSupervisor({
        taskId: 'synthetic-task-4',
        supervisorId: supId,
        notes: null,
        idempotencyKey: 'sup-oob-1',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('enforces TASSIGN-01 duplicate check and strict PENDING -> IN_PROGRESS -> COMPLETED transition', async () => {
    await login('field.supervisor@example.test')
    const snap = await taskWorkflowService.listTaskAssignments()
    expect(snap.canAssign).toBe(true)

    // Duplicate seeded assignment rejected
    await expect(
      taskWorkflowService.createTaskAssignment({
        taskId: 'synthetic-task-1',
        volunteerAssignmentId: 'assignment-1',
        idempotencyKey: 'ta-dup-1',
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE' })

    // Field supervisor cannot transition volunteer task status
    await expect(
      taskWorkflowService.updateTaskAssignmentStatus({
        id: 'synthetic-tassign-2',
        version: 1,
        status: 'IN_PROGRESS',
        idempotencyKey: 'ta-fs-status',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('volunteer@example.test')
    // Cannot jump PENDING -> COMPLETED
    await expect(
      taskWorkflowService.updateTaskAssignmentStatus({
        id: 'synthetic-tassign-2',
        version: 1,
        status: 'COMPLETED',
        idempotencyKey: 'ta-jump-1',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' })

    const started = await taskWorkflowService.updateTaskAssignmentStatus({
      id: 'synthetic-tassign-2',
      version: 1,
      status: 'IN_PROGRESS',
      idempotencyKey: 'ta-start-1',
    })
    expect(started.record.status).toBe('IN_PROGRESS')
    expect(started.record.version).toBe(2)

    const done = await taskWorkflowService.updateTaskAssignmentStatus({
      id: 'synthetic-tassign-2',
      version: 2,
      status: 'COMPLETED',
      idempotencyKey: 'ta-done-1',
    })
    expect(done.record.status).toBe('COMPLETED')
    expect(done.record.completedAt).toBeTruthy()
  })

  it('supports TPROG-01 volunteer submission with evidence and supervisor review validation', async () => {
    expect(() =>
      validateTaskProgressInput({
        taskAssignmentId: 'synthetic-tassign-1',
        progressPercent: 105,
        description: 'Invalid percent',
        workCompleted: null,
        challenges: null,
        idempotencyKey: 'tp-bad-pct',
      }),
    ).toThrow('VALIDATION')

    expect(() =>
      validateReviewTaskProgressInput({
        submissionId: 'synthetic-tprog-1',
        decision: 'REVISION_REQUESTED',
        notes: 'no',
        idempotencyKey: 'tp-bad-rev',
      }),
    ).toThrow('VALIDATION')

    await login('volunteer@example.test')
    const submitted = await taskWorkflowService.submitTaskProgress({
      taskAssignmentId: 'synthetic-tassign-1',
      progressPercent: 85,
      description: 'Completed 26 of 30 household visits.',
      workCompleted: 'Logged visits 19-26.',
      challenges: 'Rain delayed afternoon route.',
      evidence: { originalName: 'visits-batch-2.png', mediaType: 'image/png', byteSize: 4096 },
      idempotencyKey: 'tp-sub-1',
    })
    expect(submitted.submission.status).toBe('SUBMITTED')
    expect(submitted.submission.evidence).toHaveLength(1)

    await expect(
      taskWorkflowService.reviewTaskProgress({
        submissionId: submitted.submission.id,
        decision: 'APPROVED',
        notes: 'Self-review attempt',
        idempotencyKey: 'tp-self-rev',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('field.supervisor@example.test')
    const reviewed = await taskWorkflowService.reviewTaskProgress({
      submissionId: submitted.submission.id,
      decision: 'REVISION_REQUESTED',
      notes: 'Please attach the signed clinic summary sheet.',
      idempotencyKey: 'tp-rev-1',
    })
    expect(reviewed.submission.status).toBe('REVISION_REQUESTED')
    expect(reviewed.submission.reviews).toHaveLength(1)
  })

  it('validates live mappers strictly and keeps EN/AM copy parity with zero Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const supRecord = {
      id: 'sup-1',
      taskId: 'task-1',
      supervisorId: admin.id,
      supervisorName: admin.name,
      assignedById: admin.id,
      assignedByName: admin.name,
      status: 'ACTIVE' as const,
      notes: null,
      assignedAt: '2026-12-22T08:00:00Z',
      endedAt: null,
    }
    const assignRecord = {
      id: 'ta-1',
      taskId: 'task-1',
      taskTitle: 'Task One',
      projectId: 'proj-1',
      projectName: 'Project One',
      departmentName: 'Health',
      volunteerAssignmentId: 'va-1',
      volunteerId: 'vol-1',
      volunteerName: 'Vol One',
      branchName: 'Branch A',
      areaName: 'Area A',
      supervisorId: admin.id,
      supervisorName: admin.name,
      assignedByName: admin.name,
      status: 'IN_PROGRESS' as const,
      latestProgressPercent: 50,
      submissionCount: 1,
      assignedAt: '2026-12-22T08:00:00Z',
      completedAt: null,
      canUpdateStatus: true,
      version: 1,
      updatedAt: '2026-12-22T08:00:00Z',
    }
    const subRecord = {
      id: 'tp-1',
      taskAssignmentId: 'ta-1',
      submittedById: 'vol-1',
      submittedByName: 'Vol One',
      progressPercent: 50,
      description: 'Halfway done.',
      workCompleted: null,
      challenges: null,
      status: 'SUBMITTED' as const,
      submittedAt: '2026-12-22T08:00:00Z',
      updatedAt: '2026-12-22T08:00:00Z',
      evidence: [],
      reviews: [],
    }

    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: {
            ownerId: admin.id,
            complete: true,
            generatedAt: '2026-12-22T08:00:00Z',
            taskId: 'task-1',
            taskTitle: 'Task One',
            projectId: 'proj-1',
            projectName: 'Project One',
            departmentName: 'Health',
            canAssign: true,
            supervisorOptions: [],
            assignments: [supRecord],
          },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: supRecord, replayed: false } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: {
            ownerId: admin.id,
            complete: true,
            generatedAt: '2026-12-22T08:00:00Z',
            canAssign: true,
            taskOptions: [],
            volunteerAssignmentOptions: [],
            records: [assignRecord],
          },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { record: assignRecord, replayed: false } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({
          success: true,
          data: {
            ownerId: admin.id,
            complete: true,
            generatedAt: '2026-12-22T08:00:00Z',
            assignment: assignRecord,
            canSubmit: true,
            canReview: true,
            submissions: [subRecord],
          },
        }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { submission: subRecord, replayed: false } }), { status: 200 }))

    const client = new AuthClient('/api', fetcher)
    expect(mapTaskSupervisorHistory(await client.organization('/api/v1/tasks/task-1/supervisor-assignments', 'GET'), admin, 'task-1').assignments).toHaveLength(1)
    expect(mapTaskSupervisorSaved(await client.organization('/api/v1/tasks/task-1/supervisor-assignments', 'POST', { idempotencyKey: 'k1' }), admin).record.id).toBe('sup-1')
    expect(mapTaskAssignments(await client.organization('/api/v1/task-assignments', 'GET'), admin).records).toHaveLength(1)
    expect(mapTaskAssignmentSaved(await client.organization('/api/v1/task-assignments', 'POST', { idempotencyKey: 'k2' }), admin).record.id).toBe('ta-1')
    expect(mapTaskProgress(await client.organization('/api/v1/task-assignments/ta-1/progress', 'GET'), admin, 'ta-1').submissions).toHaveLength(1)
    expect(mapTaskProgressSaved(await client.organization('/api/v1/task-assignments/ta-1/progress', 'POST', { idempotencyKey: 'k3' }), admin).submission.id).toBe('tp-1')

    expect(() => mapTaskAssignmentSaved({ record: { ...assignRecord, password: 'leak' }, replayed: false }, admin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(taskWorkflowCopy.am).sort()).toEqual(Object.keys(taskWorkflowCopy.en).sort())
    expect(JSON.stringify(taskWorkflowCopy.am)).not.toContain('።')
  })
})
