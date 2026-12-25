import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canAccessMyAllowances,
  canDecideProjectRequests,
  canReadVolunteerProfilesOrRequests,
  mapMyAllowancesDto,
  mapProjectRequestsDto,
  mapVolunteerProfilesDto,
  validateApproveProjectRequest,
  validateMyAllowanceInput,
  validateRejectProjectRequest,
  type VolunteerExtrasService,
} from '../contracts/volunteer-extras'

async function guardMyAllowances(signal?: AbortSignal) {
  const me = await authService.restore(signal)
  if (!me) throw new AreaError('SESSION_EXPIRED')
  if (!canAccessMyAllowances(me)) throw new AreaError('FORBIDDEN')
  return me
}

async function guardProfiles(signal?: AbortSignal) {
  const me = await authService.restore(signal)
  if (!me) throw new AreaError('SESSION_EXPIRED')
  if (!canReadVolunteerProfilesOrRequests(me)) throw new AreaError('FORBIDDEN')
  return me
}

export const volunteerExtrasService: VolunteerExtrasService = {
  async loadMyAllowances(signal) {
    const me = await guardMyAllowances(signal)
    const [assignmentsRaw, requestsRaw] = await Promise.all([
      client.organization('/api/volunteers/me/allowances/assignments', 'GET', undefined, signal),
      client.organization('/api/volunteers/me/allowances', 'GET', undefined, signal),
    ])
    return mapMyAllowancesDto(assignmentsRaw, requestsRaw, me)
  },

  async submitMyAllowance(input, signal) {
    await guardMyAllowances(signal)
    if (validateMyAllowanceInput({
      volunteerAssignmentId: input.volunteerAssignmentId,
      amount: String(input.amount),
      currency: input.currency,
      reason: input.reason,
    })) throw new AreaError('VALIDATION')
    const res = await client.organization('/api/volunteers/me/allowances', 'POST', input, signal)
    return { id: String(res.id ?? ''), replayed: res.replayed === true }
  },

  async loadProjectRequests(status, signal) {
    const me = await guardProfiles(signal)
    const qs = status ? `?status=${encodeURIComponent(status)}` : ''
    const raw = await client.organization(`/api/volunteer-project-requests${qs}`, 'GET', undefined, signal)
    return mapProjectRequestsDto(raw, me)
  },

  async approveProjectRequest(input, signal) {
    const me = await guardProfiles(signal)
    if (!canDecideProjectRequests(me)) throw new AreaError('FORBIDDEN')
    if (validateApproveProjectRequest({
      branchId: input.branchId,
      supervisorId: input.supervisorId,
      startDate: input.startDate,
      endDate: input.endDate ?? '',
    })) throw new AreaError('VALIDATION')
    await client.organization(
      `/api/volunteer-project-requests/${encodeURIComponent(input.id)}/approve`,
      'POST',
      input,
      signal,
    )
    return { id: input.id, status: 'APPROVED' }
  },

  async rejectProjectRequest(input, signal) {
    const me = await guardProfiles(signal)
    if (!canDecideProjectRequests(me)) throw new AreaError('FORBIDDEN')
    if (validateRejectProjectRequest(input.rejectionReason)) throw new AreaError('VALIDATION')
    await client.organization(
      `/api/volunteer-project-requests/${encodeURIComponent(input.id)}/reject`,
      'POST',
      input,
      signal,
    )
    return { id: input.id, status: 'REJECTED' }
  },

  async loadProfiles(filters, signal) {
    const me = await guardProfiles(signal)
    const params = new URLSearchParams()
    if (filters?.search) params.set('search', filters.search)
    if (filters?.departmentId) params.set('departmentId', filters.departmentId)
    if (filters?.projectId) params.set('projectId', filters.projectId)
    if (filters?.unassignedOnly) params.set('unassignedOnly', 'true')
    const base = filters?.unassignedOnly ? '/api/volunteers/profiles/unassigned' : '/api/volunteers/profiles'
    const qs = params.toString() ? `?${params}` : ''
    const raw = await client.organization(`${base}${qs}`, 'GET', undefined, signal)
    return mapVolunteerProfilesDto(raw, me)
  },
}
