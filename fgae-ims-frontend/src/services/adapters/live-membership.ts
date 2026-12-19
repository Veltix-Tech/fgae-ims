import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadOwnMembership,
  mapMembership,
  mapMembershipApplied,
  validateMembershipApply,
  type MembershipService,
} from '../contracts/membership'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadOwnMembership(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const membershipService: MembershipService = {
  async load(targetOwnerId, signal) {
    const i = await guard(signal)
    const trimmed = targetOwnerId?.trim() || undefined
    const path = trimmed && trimmed !== i.id
      ? `/membership/me?${new URLSearchParams({ ownerId: trimmed })}`
      : '/membership/me'
    return mapMembership(await client.organization(path, 'GET', undefined, signal), i, trimmed)
  },
  async apply(input, signal) {
    const i = await guard(signal)
    const next = validateMembershipApply(input)
    return mapMembershipApplied(
      await client.organization('/membership/applications', 'POST', next, signal),
      i,
      next,
    )
  },
}
