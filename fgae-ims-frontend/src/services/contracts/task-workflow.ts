import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const taskSupervisorStatuses = ['ACTIVE', 'REASSIGNED', 'CANCELLED'] as const
export type TaskSupervisorStatus = typeof taskSupervisorStatuses[number]

export const taskAssignmentStatuses = ['PENDING', 'IN_PROGRESS', 'COMPLETED'] as const
export type TaskAssignmentStatus = typeof taskAssignmentStatuses[number]

export const taskProgressStatuses = ['SUBMITTED', 'APPROVED', 'REVISION_REQUESTED'] as const
export type TaskProgressStatus = typeof taskProgressStatuses[number]

export const taskProgressDecisions = ['APPROVED', 'REVISION_REQUESTED'] as const
export type TaskProgressDecision = typeof taskProgressDecisions[number]

const workflowReadRoles = new Set([
  'AREA_MANAGER',
  'PROJECT_MANAGER',
  'BRANCH_MANAGER',
  'VOLUNTEER_MANAGER',
  'FIELD_SUPERVISOR',
  'HR',
  'VOLUNTEER',
])

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword

export function canReadTaskWorkflow(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => workflowReadRoles.has(g.role) && ['global', 'area', 'branch', 'project', 'supervision', 'self'].includes(g.scope.kind),
      ))
  )
}

export function canAssignTaskSupervisor(identity: Identity, projectId: string): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === projectId)),
      ))
  )
}

export function canAssignVolunteersToTask(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => g.role === 'FIELD_SUPERVISOR' && ['global', 'area', 'branch', 'supervision'].includes(g.scope.kind)))
  )
}

export function canUpdateTaskAssignmentStatus(identity: Identity, volunteerId: string): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) || (identity.grants.some(g => g.role === 'VOLUNTEER') && identity.id === volunteerId))
  )
}

export function canSubmitTaskProgress(identity: Identity, volunteerId: string): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) || (identity.grants.some(g => g.role === 'VOLUNTEER') && identity.id === volunteerId))
  )
}

export function canReviewTaskProgress(identity: Identity, supervisorId: string | null): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR' && ['global', 'area', 'branch', 'supervision'].includes(g.scope.kind)) &&
        (!supervisorId || identity.id === supervisorId)))
  )
}

export interface SupervisorOption {
  id: string
  name: string
  email: string
}

export interface TaskSupervisorRecord {
  id: string
  taskId: string
  supervisorId: string
  supervisorName: string
  assignedById: string
  assignedByName: string
  status: TaskSupervisorStatus
  notes: string | null
  assignedAt: string
  endedAt: string | null
}

export interface TaskSupervisorHistorySnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  taskId: string
  taskTitle: string
  projectId: string
  projectName: string
  departmentName: string
  canAssign: boolean
  supervisorOptions: SupervisorOption[]
  assignments: TaskSupervisorRecord[]
}

export interface TaskAssignOption {
  id: string
  title: string
  projectId: string
  projectName: string
}

export interface VolunteerAssignOption {
  id: string
  volunteerId: string
  volunteerName: string
  branchName: string
  areaName: string
  status: 'ACTIVE' | 'COMPLETED'
}

export interface TaskAssignmentRecord {
  id: string
  taskId: string
  taskTitle: string
  projectId: string
  projectName: string
  departmentName: string
  volunteerAssignmentId: string
  volunteerId: string
  volunteerName: string
  branchName: string
  areaName: string
  supervisorId: string | null
  supervisorName: string | null
  assignedByName: string
  status: TaskAssignmentStatus
  latestProgressPercent: number
  submissionCount: number
  assignedAt: string
  completedAt: string | null
  canUpdateStatus: boolean
  version: number
  updatedAt: string
}

export interface TaskAssignmentsSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  canAssign: boolean
  taskOptions: TaskAssignOption[]
  volunteerAssignmentOptions: VolunteerAssignOption[]
  records: TaskAssignmentRecord[]
}

export interface TaskProgressEvidenceRecord {
  id: string
  submissionId: string
  originalName: string
  mediaType: string
  byteSize: number
  uploadedAt: string
}

export interface TaskProgressReviewRecord {
  id: string
  submissionId: string
  reviewerId: string
  reviewerName: string
  decision: TaskProgressDecision
  notes: string | null
  reviewedAt: string
}

export interface TaskProgressSubmissionRecord {
  id: string
  taskAssignmentId: string
  submittedById: string
  submittedByName: string
  progressPercent: number
  description: string
  workCompleted: string | null
  challenges: string | null
  status: TaskProgressStatus
  submittedAt: string
  updatedAt: string
  evidence: TaskProgressEvidenceRecord[]
  reviews: TaskProgressReviewRecord[]
}

export interface TaskProgressSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  assignment: TaskAssignmentRecord
  canSubmit: boolean
  canReview: boolean
  submissions: TaskProgressSubmissionRecord[]
}

export interface AssignSupervisorInput {
  taskId: string
  supervisorId: string
  notes: string | null
  idempotencyKey: string
}

export interface CreateTaskAssignmentInput {
  taskId: string
  volunteerAssignmentId: string
  idempotencyKey: string
}

export interface UpdateTaskAssignmentStatusInput {
  id: string
  version: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  idempotencyKey: string
}

export interface CreateTaskProgressInput {
  taskAssignmentId: string
  progressPercent: number
  description: string
  workCompleted: string | null
  challenges: string | null
  evidence?: { originalName: string; mediaType: string; byteSize: number } | null
  idempotencyKey: string
}

export interface ReviewTaskProgressInput {
  submissionId: string
  decision: TaskProgressDecision
  notes: string | null
  idempotencyKey: string
}

export interface TaskWorkflowService {
  listTaskSupervisors(taskId: string, signal?: AbortSignal): Promise<TaskSupervisorHistorySnapshot>
  assignTaskSupervisor(
    input: AssignSupervisorInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: TaskSupervisorRecord; replayed: boolean }>
  listTaskAssignments(
    filters?: { status?: string; taskId?: string },
    signal?: AbortSignal,
  ): Promise<TaskAssignmentsSnapshot>
  createTaskAssignment(
    input: CreateTaskAssignmentInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: TaskAssignmentRecord; replayed: boolean }>
  updateTaskAssignmentStatus(
    input: UpdateTaskAssignmentStatusInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: TaskAssignmentRecord; replayed: boolean }>
  listTaskProgress(taskAssignmentId: string, signal?: AbortSignal): Promise<TaskProgressSnapshot>
  submitTaskProgress(
    input: CreateTaskProgressInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; submission: TaskProgressSubmissionRecord; replayed: boolean }>
  reviewTaskProgress(
    input: ReviewTaskProgressInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; submission: TaskProgressSubmissionRecord; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validSupStatus = new Set<TaskSupervisorStatus>(taskSupervisorStatuses)
const validAssignStatus = new Set<TaskAssignmentStatus>(taskAssignmentStatuses)
const validProgStatus = new Set<TaskProgressStatus>(taskProgressStatuses)
const validDecisions = new Set<TaskProgressDecision>(taskProgressDecisions)
export const allowedEvidenceTypes = new Set(['application/pdf', 'image/jpeg', 'image/png'])
export const maxEvidenceBytes = 10 * 1024 * 1024

export function validateAssignSupervisorInput<T extends AssignSupervisorInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const notes = input.notes?.trim() || null
  if (
    !text(input.taskId) ||
    !text(input.supervisorId) ||
    (notes !== null && notes.length > 2000) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, notes }
}

export function validateCreateTaskAssignmentInput<T extends CreateTaskAssignmentInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  if (!text(input.taskId) || !text(input.volunteerAssignmentId) || !text(input.idempotencyKey) || input.idempotencyKey.length > 100) {
    throw new AreaError('VALIDATION')
  }
  return input
}

export function validateTaskProgressInput<T extends CreateTaskProgressInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const description = input.description.trim()
  const workCompleted = input.workCompleted?.trim() || null
  const challenges = input.challenges?.trim() || null
  const evidence = input.evidence ?? null
  if (
    !text(input.taskAssignmentId) ||
    !Number.isInteger(input.progressPercent) || input.progressPercent < 0 || input.progressPercent > 100 ||
    description.length < 3 || description.length > 5000 ||
    (workCompleted !== null && workCompleted.length > 5000) ||
    (challenges !== null && challenges.length > 5000) ||
    (evidence !== null && (!text(evidence.originalName) || !allowedEvidenceTypes.has(evidence.mediaType) || evidence.byteSize <= 0 || evidence.byteSize > maxEvidenceBytes)) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, description, workCompleted, challenges, evidence }
}

export function validateReviewTaskProgressInput<T extends ReviewTaskProgressInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const notes = input.notes?.trim() || null
  if (
    !text(input.submissionId) ||
    !validDecisions.has(input.decision) ||
    (input.decision === 'REVISION_REQUESTED' && (notes === null || notes.length < 5)) ||
    (notes !== null && notes.length > 3000) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, notes }
}

function validSupRecord(r: TaskSupervisorRecord): boolean {
  return (
    !!r && !hasSecretKey(r) &&
    text(r.id) && text(r.taskId) && text(r.supervisorId) && text(r.supervisorName) &&
    validSupStatus.has(r.status) && instant(r.assignedAt)
  )
}

function validAssignRecord(r: TaskAssignmentRecord): boolean {
  return (
    !!r && !hasSecretKey(r) &&
    text(r.id) && text(r.taskId) && text(r.volunteerAssignmentId) && text(r.volunteerId) &&
    validAssignStatus.has(r.status) &&
    Number.isSafeInteger(r.latestProgressPercent) && r.latestProgressPercent >= 0 && r.latestProgressPercent <= 100 &&
    Number.isSafeInteger(r.submissionCount) && r.submissionCount >= 0 &&
    Number.isSafeInteger(r.version) && r.version >= 1 &&
    instant(r.assignedAt) && instant(r.updatedAt) &&
    typeof r.canUpdateStatus === 'boolean'
  )
}

function validSubmission(s: TaskProgressSubmissionRecord): boolean {
  return (
    !!s && !hasSecretKey(s) &&
    text(s.id) && text(s.taskAssignmentId) && text(s.submittedById) &&
    Number.isInteger(s.progressPercent) && s.progressPercent >= 0 && s.progressPercent <= 100 &&
    text(s.description) && validProgStatus.has(s.status) &&
    instant(s.submittedAt) && instant(s.updatedAt) &&
    Array.isArray(s.evidence) && Array.isArray(s.reviews) &&
    s.evidence.every(e => !!e && !hasSecretKey(e) && text(e.id) && text(e.originalName)) &&
    s.reviews.every(r => !!r && !hasSecretKey(r) && text(r.id) && validDecisions.has(r.decision) && instant(r.reviewedAt))
  )
}

export function mapTaskSupervisorHistory(value: unknown, identity: Identity, taskId: string): TaskSupervisorHistorySnapshot {
  const d = value as TaskSupervisorHistorySnapshot
  if (!canReadTaskWorkflow(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    d.taskId !== taskId || !instant(d.generatedAt) || typeof d.canAssign !== 'boolean' ||
    !Array.isArray(d.supervisorOptions) || !Array.isArray(d.assignments) ||
    !d.assignments.every(r => validSupRecord(r) && r.taskId === taskId)
  ) return fail()
  return { ...d, identity }
}

export function mapTaskSupervisorSaved(value: unknown, identity: Identity) {
  const d = value as { record: TaskSupervisorRecord; replayed: boolean }
  if (!canReadTaskWorkflow(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validSupRecord(d.record)) return fail()
  return { identity, record: d.record, replayed: d.replayed }
}

export function mapTaskAssignments(value: unknown, identity: Identity): TaskAssignmentsSnapshot {
  const d = value as TaskAssignmentsSnapshot
  if (!canReadTaskWorkflow(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || typeof d.canAssign !== 'boolean' ||
    !Array.isArray(d.taskOptions) || !Array.isArray(d.volunteerAssignmentOptions) ||
    !Array.isArray(d.records) || !d.records.every(validAssignRecord)
  ) return fail()
  return { ...d, identity }
}

export function mapTaskAssignmentSaved(value: unknown, identity: Identity) {
  const d = value as { record: TaskAssignmentRecord; replayed: boolean }
  if (!canReadTaskWorkflow(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validAssignRecord(d.record)) return fail()
  return { identity, record: d.record, replayed: d.replayed }
}

export function mapTaskProgress(value: unknown, identity: Identity, taskAssignmentId: string): TaskProgressSnapshot {
  const d = value as TaskProgressSnapshot
  if (!canReadTaskWorkflow(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !validAssignRecord(d.assignment) || d.assignment.id !== taskAssignmentId ||
    typeof d.canSubmit !== 'boolean' || typeof d.canReview !== 'boolean' ||
    !Array.isArray(d.submissions) || !d.submissions.every(s => validSubmission(s) && s.taskAssignmentId === taskAssignmentId)
  ) return fail()
  return { ...d, identity }
}

export function mapTaskProgressSaved(value: unknown, identity: Identity) {
  const d = value as { submission: TaskProgressSubmissionRecord; replayed: boolean }
  if (!canReadTaskWorkflow(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validSubmission(d.submission)) return fail()
  return { identity, submission: d.submission, replayed: d.replayed }
}
