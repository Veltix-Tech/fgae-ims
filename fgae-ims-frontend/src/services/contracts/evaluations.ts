import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'
import type { TaskAssignmentRecord, TaskProgressSubmissionRecord } from './task-workflow'

export const evaluationStatuses = ['PENDING_CONFIRMATION', 'CONFIRMED', 'RETURNED_FOR_REVISION'] as const
export type EvaluationStatus = typeof evaluationStatuses[number]

export const evaluationDecisions = ['CONFIRMED', 'RETURNED_FOR_REVISION'] as const
export type EvaluationDecision = typeof evaluationDecisions[number]

const ready = (i: Identity) => i.accountState === 'ACTIVE' && !i.mustChangePassword

export function canReadMyTaskProgress(identity: Identity): boolean {
  return ready(identity) && (isGlobalAdmin(identity) || identity.grants.some(g => g.role === 'VOLUNTEER'))
}

export function canReadEvaluations(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          ['AREA_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR', 'VOLUNTEER'].includes(g.role) &&
          ['global', 'area', 'branch', 'project', 'supervision', 'self'].includes(g.scope.kind),
      ))
  )
}

export function canReadAllEvaluations(identity: Identity): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(g => ['AREA_MANAGER', 'PROJECT_MANAGER', 'FIELD_SUPERVISOR'].includes(g.role)))
  )
}

export function canSubmitEvaluation(identity: Identity, supervisorId: string | null): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      (identity.grants.some(g => g.role === 'FIELD_SUPERVISOR') && (!supervisorId || identity.id === supervisorId)))
  )
}

export function canConfirmEvaluation(identity: Identity, projectId: string): boolean {
  return (
    ready(identity) &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          g.role === 'AREA_MANAGER' ||
          (g.role === 'PROJECT_MANAGER' && (g.scope.kind === 'global' || (g.scope.kind === 'project' && g.scope.id === projectId))),
      ))
  )
}

export interface MyProgressItem extends TaskProgressSubmissionRecord {
  taskTitle: string
  projectName: string
  departmentName: string
  assignmentStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
}

export interface MyTaskProgressSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  submissions: MyProgressItem[]
}

export interface EvaluationVersionRecord {
  id: string
  evaluationId: string
  version: number
  overallRating: number
  feedback: string
  strengths: string | null
  areasForImprovement: string | null
  createdById: string
  createdByName: string
  submittedAt: string
}

export interface EvaluationReviewRecord {
  id: string
  evaluationId: string
  versionId: string
  reviewerId: string
  reviewerName: string
  decision: EvaluationDecision
  notes: string | null
  reviewedAt: string
}

export interface EvaluationRecord {
  id: string
  taskAssignmentId: string
  taskTitle: string
  projectId: string
  projectName: string
  departmentName: string
  volunteerId: string
  volunteerName: string
  supervisorId: string | null
  supervisorName: string | null
  status: EvaluationStatus
  currentVersion: number
  overallRating: number
  feedback: string
  strengths: string | null
  areasForImprovement: string | null
  confirmedByName: string | null
  confirmedAt: string | null
  submittedAt: string
  updatedAt: string
  versions: EvaluationVersionRecord[]
  reviews: EvaluationReviewRecord[]
}

export interface EvaluationsSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  isOwnOnly: boolean
  records: EvaluationRecord[]
}

export interface EvaluationSubmissionContextSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  assignment: TaskAssignmentRecord
  canSubmit: boolean
  evaluation: EvaluationRecord | null
}

export interface SubmitEvaluationInput {
  taskAssignmentId: string
  overallRating: number
  feedback: string
  strengths: string | null
  areasForImprovement: string | null
  idempotencyKey: string
}

export interface EvaluationDetailSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  evaluation: EvaluationRecord
  canConfirm: boolean
}

export interface ReviewEvaluationInput {
  evaluationId: string
  decision: EvaluationDecision
  notes: string | null
  idempotencyKey: string
}

export interface EvaluationService {
  listMyProgress(signal?: AbortSignal): Promise<MyTaskProgressSnapshot>
  listEvaluations(signal?: AbortSignal): Promise<EvaluationsSnapshot>
  getAssignmentEvaluationContext(taskAssignmentId: string, signal?: AbortSignal): Promise<EvaluationSubmissionContextSnapshot>
  submitEvaluation(
    input: SubmitEvaluationInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; evaluation: EvaluationRecord; replayed: boolean }>
  getEvaluationDetail(evaluationId: string, signal?: AbortSignal): Promise<EvaluationDetailSnapshot>
  reviewEvaluation(
    input: ReviewEvaluationInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; evaluation: EvaluationRecord; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStatuses = new Set<EvaluationStatus>(evaluationStatuses)

export function validateSubmitEvaluationInput<T extends SubmitEvaluationInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const feedback = input.feedback.trim()
  const strengths = input.strengths?.trim() || null
  const areasForImprovement = input.areasForImprovement?.trim() || null
  if (
    !text(input.taskAssignmentId) ||
    !Number.isInteger(input.overallRating) || input.overallRating < 1 || input.overallRating > 10 ||
    feedback.length < 10 || feedback.length > 5000 ||
    (strengths !== null && strengths.length > 3000) ||
    (areasForImprovement !== null && areasForImprovement.length > 3000) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, feedback, strengths, areasForImprovement }
}

function validEval(e: EvaluationRecord): boolean {
  return (
    !!e && !hasSecretKey(e) &&
    text(e.id) && text(e.taskAssignmentId) &&
    validStatuses.has(e.status) &&
    Number.isSafeInteger(e.currentVersion) && e.currentVersion >= 1 &&
    Number.isInteger(e.overallRating) && e.overallRating >= 1 && e.overallRating <= 10 &&
    text(e.feedback) && instant(e.submittedAt) && instant(e.updatedAt) &&
    Array.isArray(e.versions) && Array.isArray(e.reviews)
  )
}

export function mapMyTaskProgress(value: unknown, identity: Identity): MyTaskProgressSnapshot {
  const d = value as MyTaskProgressSnapshot
  if (!canReadMyTaskProgress(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !Array.isArray(d.submissions)) {
    return fail()
  }
  if (!d.submissions.every(s => !!s && !hasSecretKey(s) && text(s.id) && text(s.taskAssignmentId) && text(s.taskTitle))) {
    return fail()
  }
  return { ...d, identity }
}

export function mapEvaluations(value: unknown, identity: Identity): EvaluationsSnapshot {
  const d = value as EvaluationsSnapshot
  if (!canReadEvaluations(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || typeof d.isOwnOnly !== 'boolean' ||
    !Array.isArray(d.records) || !d.records.every(validEval)
  ) return fail()
  return { ...d, identity }
}

export function mapEvaluationContext(value: unknown, identity: Identity, taskAssignmentId: string): EvaluationSubmissionContextSnapshot {
  const d = value as EvaluationSubmissionContextSnapshot
  if (!canReadEvaluations(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !d.assignment || d.assignment.id !== taskAssignmentId ||
    typeof d.canSubmit !== 'boolean' ||
    (d.evaluation !== null && !validEval(d.evaluation))
  ) return fail()
  return { ...d, identity }
}

export function validateReviewEvaluationInput<T extends ReviewEvaluationInput>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const notes = input.notes?.trim() || null
  if (
    !text(input.evaluationId) ||
    !evaluationDecisions.includes(input.decision) ||
    (input.decision === 'RETURNED_FOR_REVISION' && (notes === null || notes.length < 5)) ||
    (notes !== null && notes.length > 3000) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, notes }
}

export function mapEvaluationDetail(value: unknown, identity: Identity, evaluationId: string): EvaluationDetailSnapshot {
  const d = value as EvaluationDetailSnapshot
  if (!canReadEvaluations(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !validEval(d.evaluation) || d.evaluation.id !== evaluationId ||
    typeof d.canConfirm !== 'boolean'
  ) return fail()
  return { ...d, identity }
}

export function mapEvaluationSaved(value: unknown, identity: Identity) {
  const d = value as { evaluation: EvaluationRecord; replayed: boolean }
  if (!canReadEvaluations(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validEval(d.evaluation)) return fail()
  return { identity, evaluation: d.evaluation, replayed: d.replayed }
}
