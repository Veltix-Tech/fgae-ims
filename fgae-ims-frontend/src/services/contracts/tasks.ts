import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const taskPriorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const
export type TaskPriority = typeof taskPriorities[number]

const taskReadRoles = new Set([
  'AREA_MANAGER',
  'PROJECT_MANAGER',
  'BRANCH_MANAGER',
  'VOLUNTEER_MANAGER',
  'FIELD_SUPERVISOR',
  'HR',
])

export function canReadProjectTasks(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => taskReadRoles.has(g.role) && ['global', 'area', 'branch', 'project', 'supervision'].includes(g.scope.kind),
      ))
  )
}

export function canWriteProjectTasks(identity: Identity, projectId: string): boolean {
  if (identity.accountState !== 'ACTIVE' || identity.mustChangePassword) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === projectId)),
    )
  )
}

export function canReadSupervisedTasks(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'FIELD_SUPERVISOR' && ['global', 'area', 'branch', 'supervision'].includes(g.scope.kind)))
  )
}

export interface DepartmentOption {
  id: string
  code: string
  name: string
}

export interface ProjectTaskRecord {
  id: string
  projectId: string
  projectName: string
  departmentId: string
  departmentName: string
  title: string
  description: string | null
  priority: TaskPriority
  startDate: string | null
  dueDate: string | null
  expectedDeliverables: string | null
  supervisorId: string | null
  supervisorName: string | null
  version: number
  updatedAt: string
}

export interface ProjectTasksSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  projectId: string
  projectName: string
  areaId: string
  areaName: string
  canWrite: boolean
  departments: DepartmentOption[]
  tasks: ProjectTaskRecord[]
}

export interface ProjectTaskWriteInput {
  projectId: string
  taskId?: string
  version?: number
  departmentId: string
  title: string
  description: string | null
  priority: TaskPriority
  startDate: string | null
  dueDate: string | null
  expectedDeliverables: string | null
  idempotencyKey: string
}

export interface EligibleVolunteer {
  id: string
  name: string
  branchName: string
  areaName: string
  status: 'ACTIVE' | 'INACTIVE'
}

export interface SupervisedTaskRecord extends ProjectTaskRecord {
  eligibleCount: number
  assignedAt: string
  notes: string | null
}

export interface SupervisedTasksSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  tasks: SupervisedTaskRecord[]
}

export interface TaskService {
  listProjectTasks(projectId: string, signal?: AbortSignal): Promise<ProjectTasksSnapshot>
  createTask(
    input: Omit<ProjectTaskWriteInput, 'taskId' | 'version'>,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; task: ProjectTaskRecord; replayed: boolean }>
  updateTask(
    input: ProjectTaskWriteInput & { taskId: string; version: number },
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; task: ProjectTaskRecord; replayed: boolean }>
  listSupervisedTasks(signal?: AbortSignal): Promise<SupervisedTasksSnapshot>
  listEligibleVolunteers(taskId: string, signal?: AbortSignal): Promise<{ identity: Identity; taskId: string; volunteers: EligibleVolunteer[] }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const dateOk = (v: string | null) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v)
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validPriorities = new Set<TaskPriority>(taskPriorities)

export function validateProjectTaskInput<T extends Omit<ProjectTaskWriteInput, 'taskId' | 'version'>>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const title = input.title.trim()
  const description = input.description?.trim() || null
  const startDate = input.startDate?.trim() || null
  const dueDate = input.dueDate?.trim() || null
  const expectedDeliverables = input.expectedDeliverables?.trim() || null
  if (
    !text(input.projectId) ||
    !text(input.departmentId) ||
    title.length < 2 || title.length > 150 ||
    (description !== null && description.length > 2000) ||
    !validPriorities.has(input.priority) ||
    !dateOk(startDate) || !dateOk(dueDate) ||
    (startDate !== null && dueDate !== null && dueDate < startDate) ||
    (expectedDeliverables !== null && expectedDeliverables.length > 5000) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, title, description, startDate, dueDate, expectedDeliverables }
}

function validTask(t: ProjectTaskRecord): boolean {
  return (
    !!t && !hasSecretKey(t) &&
    text(t.id) && text(t.projectId) && text(t.departmentId) && text(t.title) &&
    validPriorities.has(t.priority) &&
    Number.isSafeInteger(t.version) && t.version >= 1 &&
    instant(t.updatedAt)
  )
}

export function mapProjectTasks(value: unknown, identity: Identity, projectId: string): ProjectTasksSnapshot {
  const d = value as ProjectTasksSnapshot
  if (!canReadProjectTasks(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    d.projectId !== projectId || !instant(d.generatedAt) ||
    typeof d.canWrite !== 'boolean' ||
    !Array.isArray(d.departments) || !Array.isArray(d.tasks)
  ) return fail()
  if (!d.tasks.every(t => validTask(t) && t.projectId === projectId)) return fail()
  return { ...d, identity }
}

export function mapTaskSaved(value: unknown, identity: Identity) {
  const d = value as { task: ProjectTaskRecord; replayed: boolean }
  if (!canReadProjectTasks(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validTask(d.task)) return fail()
  return { identity, task: d.task, replayed: d.replayed }
}

export function mapSupervisedTasks(value: unknown, identity: Identity): SupervisedTasksSnapshot {
  const d = value as SupervisedTasksSnapshot
  if (!canReadSupervisedTasks(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !Array.isArray(d.tasks)) {
    return fail()
  }
  if (!d.tasks.every(t => validTask(t) && Number.isSafeInteger(t.eligibleCount) && t.eligibleCount >= 0 && instant(t.assignedAt))) {
    return fail()
  }
  return { ...d, identity }
}

export function mapEligibleVolunteers(value: unknown, identity: Identity, taskId: string) {
  const d = value as { taskId: string; volunteers: EligibleVolunteer[] }
  if (!canReadSupervisedTasks(identity)) return fail()
  if (!d || hasSecretKey(d) || d.taskId !== taskId || !Array.isArray(d.volunteers)) return fail()
  if (!d.volunteers.every(v => v && text(v.id) && text(v.name) && text(v.branchName) && ['ACTIVE', 'INACTIVE'].includes(v.status))) {
    return fail()
  }
  return { identity, taskId: d.taskId, volunteers: d.volunteers }
}
