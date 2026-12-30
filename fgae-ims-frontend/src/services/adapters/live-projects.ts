import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canCreateProject,
  canEditProject,
  canReadProjectRecord,
  canReadProjects,
  canReviewProjectApproval,
  canSubmitProject,
  mapProjectCreated,
  mapProjectDetail,
  mapProjectImpact,
  mapProjects,
  mapProjectUpdated,
  validateProject,
  validateProjectEdit,
  type ProjectService,
} from '../contracts/projects'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadProjects(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const projectService: ProjectService = {
  async load(signal) {
    const i = await guard(signal)
    return mapProjects(await client.organization('/projects', 'GET', undefined, signal), i)
  },
  async detail(id, signal) {
    const i = await guard(signal)
    if (!canReadProjectRecord(i, id)) throw new AreaError('FORBIDDEN')
    return mapProjectDetail(await client.organization(`/projects/${encodeURIComponent(id)}`, 'GET', undefined, signal), i, id)
  },
  async impact(id, signal) {
    const i = await guard(signal)
    if (!canEditProject(i, id)) throw new AreaError('FORBIDDEN')
    return mapProjectImpact(await client.organization(`/projects/${encodeURIComponent(id)}/impact`, 'GET', undefined, signal), i, id)
  },
  async create(input, signal) {
    const i = await guard(signal)
    if (!canCreateProject(i)) throw new AreaError('FORBIDDEN')
    const next = validateProject(input)
    return mapProjectCreated(await client.organization('/projects', 'POST', next, signal), i, next)
  },
  async update(input, signal) {
    const i = await guard(signal)
    const next = validateProjectEdit(input)
    if (!canEditProject(i, next.id)) throw new AreaError('FORBIDDEN')
    return mapProjectUpdated(await client.organization(`/projects/${encodeURIComponent(next.id)}`, 'PUT', next, signal), i, next)
  },
  async submit(id, signal) {
    const i = await guard(signal)
    if (!canSubmitProject(i, id)) throw new AreaError('FORBIDDEN')
    const res = await client.organization(`/api/v1/projects/${encodeURIComponent(id)}/submit`, 'POST', { idempotencyKey: crypto.randomUUID() }, signal)
    return { identity: i, record: (res.record ?? res) as unknown as import('../contracts/projects').ProjectRecord }
  },
  async approve(id, signal) {
    const i = await guard(signal)
    if (!canReviewProjectApproval(i)) throw new AreaError('FORBIDDEN')
    const res = await client.organization(`/api/v1/projects/${encodeURIComponent(id)}/approve`, 'POST', { decision: 'APPROVE', idempotencyKey: crypto.randomUUID() }, signal)
    return { identity: i, record: (res.record ?? res) as unknown as import('../contracts/projects').ProjectRecord }
  },
  async reject(input, signal) {
    const i = await guard(signal)
    if (!canReviewProjectApproval(i)) throw new AreaError('FORBIDDEN')
    const reason = input.rejectionReason.trim()
    if (reason.length < 5 || reason.length > 1000) throw new AreaError('VALIDATION')
    const res = await client.organization(`/api/v1/projects/${encodeURIComponent(input.id)}/reject`, 'POST', { decision: 'REJECT', rejectionReason: reason, idempotencyKey: input.idempotencyKey }, signal)
    return { identity: i, record: (res.record ?? res) as unknown as import('../contracts/projects').ProjectRecord }
  },
}
