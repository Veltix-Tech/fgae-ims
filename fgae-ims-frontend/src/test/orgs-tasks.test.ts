import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { organizationService } from '../mocks/organizations'
import { taskService } from '../mocks/tasks'
import { organizationKey } from '../mocks/organization-store'
import { organizationsCopy } from '../features/organization/orgCopy'
import { tasksCopy } from '../features/tasks/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canManageOrganizations,
  mapOrganizationSaved,
  mapOrganizations,
  validateOrganizationInput,
} from '../services/contracts/organizations'
import {
  canReadProjectTasks,
  canReadSupervisedTasks,
  canWriteProjectTasks,
  mapEligibleVolunteers,
  mapProjectTasks,
  mapSupervisedTasks,
  mapTaskSaved,
  validateProjectTaskInput,
} from '../services/contracts/tasks'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('ORG-01, TASK-01, and TASK-02 permissions, persistence, and live mappers', () => {
  it('enforces ACTIVE and !mustChangePassword across all roles for orgs and tasks', async () => {
    await expect(organizationService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(taskService.listProjectTasks('fictional-project-a')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(taskService.listSupervisedTasks()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    const readRoles = new Set(['AREA_MANAGER', 'PROJECT_MANAGER', 'BRANCH_MANAGER', 'VOLUNTEER_MANAGER', 'FIELD_SUPERVISOR', 'HR'])
    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const isAdmin = acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canManageOrganizations(acc)).toBe(ready && isAdmin)
      expect(canReadProjectTasks(acc)).toBe(
        ready &&
          (isAdmin ||
            acc.grants.some(
              g => readRoles.has(g.role) && ['global', 'area', 'branch', 'project', 'supervision'].includes(g.scope.kind),
            )),
      )
      expect(canWriteProjectTasks(acc, 'fictional-project-a')).toBe(
        ready &&
          (isAdmin ||
            acc.grants.some(
              g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === 'fictional-project-a')),
            )),
      )
      expect(canReadSupervisedTasks(acc)).toBe(
        ready &&
          (isAdmin ||
            acc.grants.some(
              g => g.role === 'FIELD_SUPERVISOR' && ['global', 'area', 'branch', 'supervision'].includes(g.scope.kind),
            )),
      )
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'finance.officer@example.test',
      'project.manager@example.test',
      'volunteer@example.test',
      'member@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(organizationService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    for (const email of ['finance.officer@example.test', 'volunteer@example.test', 'member@example.test']) {
      await login(email)
      await expect(taskService.listProjectTasks('fictional-project-a')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(taskService.listSupervisedTasks()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }

    await login('project.manager@example.test')
    await expect(taskService.listSupervisedTasks()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('supports ORG-01 create, duplicate check, update, version conflict, idempotency replay, and quota rollback', async () => {
    await login('super.admin@example.test')
    const initial = await organizationService.load()
    expect(initial.records.length).toBeGreaterThanOrEqual(2)

    expect(() =>
      validateOrganizationInput({
        code: 'bad code!',
        name: 'Valid Name',
        description: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        status: 'ACTIVE',
        idempotencyKey: 'org-invalid-1',
      }),
    ).toThrow('VALIDATION')

    const input = validateOrganizationInput({
      code: 'youth-net',
      name: 'Youth Health Network',
      description: 'Regional youth outreach partner.',
      email: 'contact@youth-net.example.test',
      phone: '+251111223344',
      website: 'https://youth-net.example.test',
      address: 'Addis Ababa',
      status: 'ACTIVE',
      idempotencyKey: 'org-create-1',
    })
    expect(input.code).toBe('YOUTH-NET')

    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(organizationService.create({ ...input, idempotencyKey: 'org-quota-1' })).rejects.toMatchObject({
        code: 'STORAGE_UNAVAILABLE',
      })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await organizationService.load()).records).toHaveLength(initial.records.length)

    const created = await organizationService.create(input)
    expect(created.replayed).toBe(false)
    expect(created.record.version).toBe(1)

    const replay = await organizationService.create(input)
    expect(replay.replayed).toBe(true)
    expect(replay.record.id).toBe(created.record.id)

    await expect(
      organizationService.create({ ...input, name: 'Duplicate Code Org', idempotencyKey: 'org-dup-1' }),
    ).rejects.toMatchObject({ code: 'DUPLICATE' })

    const updated = await organizationService.update({
      ...input,
      id: created.record.id,
      version: created.record.version,
      name: 'Youth Health Network Ethiopia',
      status: 'INACTIVE',
      idempotencyKey: 'org-update-1',
    })
    expect(updated.record.version).toBe(2)
    expect(updated.record.status).toBe('INACTIVE')

    await expect(
      organizationService.update({
        ...input,
        id: created.record.id,
        version: 1,
        name: 'Stale write',
        idempotencyKey: 'org-stale-1',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('supports TASK-01 PM-scoped create/edit with date checks and TASK-02 supervised eligible volunteers', async () => {
    await login('project.manager@example.test')
    const snap = await taskService.listProjectTasks('fictional-project-a')
    expect(snap.canWrite).toBe(true)
    expect(snap.tasks.length).toBeGreaterThan(0)

    expect(() =>
      validateProjectTaskInput({
        projectId: 'fictional-project-a',
        departmentId: 'dept-health',
        title: 'Invalid dates',
        description: null,
        priority: 'HIGH',
        startDate: '2026-12-20',
        dueDate: '2026-12-10',
        expectedDeliverables: null,
        idempotencyKey: 'task-bad-date',
      }),
    ).toThrow('VALIDATION')

    const newTask = await taskService.createTask({
      projectId: 'fictional-project-a',
      departmentId: snap.departments[0]!.id,
      title: 'Community screening kit prep',
      description: 'Assemble kits before branch launch.',
      priority: 'HIGH',
      startDate: '2026-12-22',
      dueDate: '2026-12-28',
      expectedDeliverables: '120 kits verified and logged',
      idempotencyKey: 'task-create-1',
    })
    expect(newTask.replayed).toBe(false)
    expect(newTask.task.version).toBe(1)

    const replayed = await taskService.createTask({
      projectId: 'fictional-project-a',
      departmentId: snap.departments[0]!.id,
      title: 'Community screening kit prep',
      description: 'Assemble kits before branch launch.',
      priority: 'HIGH',
      startDate: '2026-12-22',
      dueDate: '2026-12-28',
      expectedDeliverables: '120 kits verified and logged',
      idempotencyKey: 'task-create-1',
    })
    expect(replayed.replayed).toBe(true)
    expect(replayed.task.id).toBe(newTask.task.id)

    const updated = await taskService.updateTask({
      projectId: 'fictional-project-a',
      taskId: newTask.task.id,
      version: 1,
      departmentId: snap.departments[0]!.id,
      title: 'Community screening kit prep (final)',
      description: 'Assemble kits before branch launch.',
      priority: 'URGENT',
      startDate: '2026-12-22',
      dueDate: '2026-12-29',
      expectedDeliverables: '150 kits verified and logged',
      idempotencyKey: 'task-update-1',
    })
    expect(updated.task.version).toBe(2)
    expect(updated.task.priority).toBe('URGENT')

    await expect(
      taskService.createTask({
        projectId: 'fictional-project-b',
        departmentId: snap.departments[0]!.id,
        title: 'Out of scope task',
        description: null,
        priority: 'LOW',
        startDate: null,
        dueDate: null,
        expectedDeliverables: null,
        idempotencyKey: 'task-oob-1',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await login('field.supervisor@example.test')
    const roSnap = await taskService.listProjectTasks('fictional-project-a')
    expect(roSnap.canWrite).toBe(false)
    await expect(
      taskService.createTask({
        projectId: 'fictional-project-a',
        departmentId: snap.departments[0]!.id,
        title: 'Supervisor blocked write',
        description: null,
        priority: 'LOW',
        startDate: null,
        dueDate: null,
        expectedDeliverables: null,
        idempotencyKey: 'task-fs-blocked',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const supervised = await taskService.listSupervisedTasks()
    expect(supervised.tasks.length).toBeGreaterThanOrEqual(2)
    const eligible = await taskService.listEligibleVolunteers(supervised.tasks[0]!.id)
    expect(eligible.volunteers.length).toBeGreaterThan(0)
    await expect(taskService.listEligibleVolunteers('synthetic-task-4')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('validates live AuthClient mappers strictly and keeps EN/AM copy parity with zero Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const orgRecord = {
      id: 'org-1',
      code: 'FGAE',
      name: 'FGAE Main',
      description: null,
      email: 'info@example.test',
      phone: null,
      website: 'https://example.test',
      address: 'Addis Ababa',
      status: 'ACTIVE' as const,
      version: 1,
      updatedAt: '2026-12-22T08:00:00Z',
    }
    const taskRecord = {
      id: 'task-1',
      projectId: 'proj-1',
      projectName: 'Project One',
      departmentId: 'dept-health',
      departmentName: 'Health',
      title: 'Outreach setup',
      description: null,
      priority: 'MEDIUM' as const,
      startDate: '2026-12-22',
      dueDate: '2026-12-30',
      expectedDeliverables: 'Attendance sheet',
      supervisorId: admin.id,
      supervisorName: admin.name,
      version: 1,
      updatedAt: '2026-12-22T08:00:00Z',
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T08:00:00Z', records: [orgRecord] },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { record: orgRecord, replayed: false } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              ownerId: admin.id,
              complete: true,
              generatedAt: '2026-12-22T08:00:00Z',
              projectId: 'proj-1',
              projectName: 'Project One',
              areaId: 'area-1',
              areaName: 'Area One',
              canWrite: true,
              departments: [{ id: 'dept-health', code: 'HEALTH', name: 'Health' }],
              tasks: [taskRecord],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { task: taskRecord, replayed: false } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              ownerId: admin.id,
              complete: true,
              generatedAt: '2026-12-22T08:00:00Z',
              tasks: [{ ...taskRecord, eligibleCount: 1, assignedAt: '2026-12-22T08:00:00Z', notes: 'Check kits' }],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              taskId: 'task-1',
              volunteers: [{ id: 'vol-1', name: 'Demo Vol', branchName: 'Branch A', areaName: 'Area A', status: 'ACTIVE' }],
            },
          }),
          { status: 200 },
        ),
      )
    const client = new AuthClient('/api', fetcher)
    expect(mapOrganizations(await client.organization('/organizations', 'GET'), admin).records).toHaveLength(1)
    expect(mapOrganizationSaved(await client.organization('/organizations', 'POST', { idempotencyKey: 'k1' }), admin).record.id).toBe('org-1')
    expect(mapProjectTasks(await client.organization('/api/v1/projects/proj-1/tasks', 'GET'), admin, 'proj-1').tasks).toHaveLength(1)
    expect(mapTaskSaved(await client.organization('/api/v1/projects/proj-1/tasks', 'POST', { idempotencyKey: 'k2' }), admin).task.id).toBe('task-1')
    expect(mapSupervisedTasks(await client.organization('/api/v1/tasks/supervised', 'GET'), admin).tasks).toHaveLength(1)
    expect(mapEligibleVolunteers(await client.organization('/api/v1/tasks/task-1/eligible-volunteers', 'GET'), admin, 'task-1').volunteers).toHaveLength(1)

    expect(() =>
      mapOrganizations(
        { ownerId: admin.id, complete: true, generatedAt: '2026-12-22T08:00:00Z', records: [{ ...orgRecord, secret: 'x' }] },
        admin,
      ),
    ).toThrow('INVALID_RESPONSE')
    expect(() => mapTaskSaved({ task: { ...taskRecord, token: 'leak' }, replayed: false }, admin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(organizationsCopy.am).sort()).toEqual(Object.keys(organizationsCopy.en).sort())
    expect(Object.keys(tasksCopy.am).sort()).toEqual(Object.keys(tasksCopy.en).sort())
    expect(JSON.stringify(organizationsCopy.am)).not.toContain('።')
    expect(JSON.stringify(tasksCopy.am)).not.toContain('።')
  })
})
