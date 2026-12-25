import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canManageOrganizations,
  mapOrganizationSaved,
  mapOrganizations,
  validateOrganizationInput,
  type OrganizationService,
} from '../contracts/organizations'

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canManageOrganizations(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const organizationService: OrganizationService = {
  async load(signal) {
    const identity = await guard(signal)
    return mapOrganizations(await client.organization('/organizations', 'GET', undefined, signal), identity)
  },
  async create(input, signal) {
    const identity = await guard(signal)
    const next = validateOrganizationInput(input)
    return mapOrganizationSaved(await client.organization('/organizations', 'POST', next, signal), identity)
  },
  async update(input, signal) {
    const identity = await guard(signal)
    const next = validateOrganizationInput(input)
    return mapOrganizationSaved(
      await client.organization(`/organizations/${encodeURIComponent(input.id)}`, 'PATCH', next, signal),
      identity,
    )
  },
}
