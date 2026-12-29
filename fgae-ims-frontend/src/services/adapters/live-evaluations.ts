import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadAllEvaluations,
  canReadEvaluations,
  canReadMyTaskProgress,
  mapEvaluationContext,
  mapEvaluationDetail,
  mapEvaluations,
  mapEvaluationSaved,
  mapMyTaskProgress,
  validateReviewEvaluationInput,
  validateSubmitEvaluationInput,
  type EvaluationService,
} from '../contracts/evaluations'

async function guardMy(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadMyTaskProgress(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardEval(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadEvaluations(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const evaluationService: EvaluationService = {
  async listMyProgress(signal) {
    const identity = await guardMy(signal)
    return mapMyTaskProgress(
      await client.organization('/api/v1/task-progress/my', 'GET', undefined, signal),
      identity,
    )
  },
  async listEvaluations(signal) {
    const identity = await guardEval(signal)
    const path = canReadAllEvaluations(identity)
      ? '/api/v1/performance-evaluations'
      : '/api/v1/performance-evaluations/my'
    return mapEvaluations(await client.organization(path, 'GET', undefined, signal), identity)
  },
  async getAssignmentEvaluationContext(taskAssignmentId, signal) {
    const identity = await guardEval(signal)
    return mapEvaluationContext(
      await client.organization(`/api/v1/task-assignments/${encodeURIComponent(taskAssignmentId)}/evaluations`, 'GET', undefined, signal),
      identity,
      taskAssignmentId,
    )
  },
  async submitEvaluation(input, signal) {
    const identity = await guardEval(signal)
    const next = validateSubmitEvaluationInput(input)
    return mapEvaluationSaved(
      await client.organization(
        `/api/v1/task-assignments/${encodeURIComponent(next.taskAssignmentId)}/evaluations`,
        'POST',
        next,
        signal,
      ),
      identity,
    )
  },
  async getEvaluationDetail(evaluationId, signal) {
    const identity = await guardEval(signal)
    return mapEvaluationDetail(
      await client.organization(`/api/v1/performance-evaluations/${encodeURIComponent(evaluationId)}`, 'GET', undefined, signal),
      identity,
      evaluationId,
    )
  },
  async reviewEvaluation(input, signal) {
    const identity = await guardEval(signal)
    const next = validateReviewEvaluationInput(input)
    return mapEvaluationSaved(
      await client.organization(
        `/api/v1/performance-evaluations/${encodeURIComponent(next.evaluationId)}/review`,
        'POST',
        next,
        signal,
      ),
      identity,
    )
  },
}
