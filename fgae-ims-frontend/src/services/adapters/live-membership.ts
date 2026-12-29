import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadOwnMembership,
  mapMembership,
  mapMembershipApplied,
  mapMembershipCorrected,
  mapMembershipDetail,
  mapMembershipRenewed,
  validateMembershipApply,
  validateMembershipCorrect,
  validateMembershipRenew,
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
  async detail(id, signal) {
    const i = await guard(signal)
    return mapMembershipDetail(
      await client.organization(`/membership/applications/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      i,
      id,
    )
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
  async correct(input, signal) {
    const i = await guard(signal)
    const next = validateMembershipCorrect(input)
    return mapMembershipCorrected(
      await client.organization(`/membership/applications/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      i,
      next,
    )
  },
  async renew(input, signal) {
    const i = await guard(signal)
    const next = validateMembershipRenew(input)
    return mapMembershipRenewed(
      await client.organization('/membership/renewals', 'POST', next, signal),
      i,
      next,
    )
  },
}
