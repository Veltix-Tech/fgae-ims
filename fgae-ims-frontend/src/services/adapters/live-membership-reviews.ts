import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadMembershipReviews,
  mapMembershipDecided,
  mapMembershipReviewDetail,
  mapMembershipReviews,
  validateMembershipDecision,
  type MembershipReviewService,
} from '../contracts/membership-reviews'

async function guard(signal?: AbortSignal) {
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadMembershipReviews(i)) throw new AreaError('FORBIDDEN')
  return i
}

export const membershipReviewService: MembershipReviewService = {
  async load(signal) {
    const i = await guard(signal)
    return mapMembershipReviews(await client.organization('/membership/reviews', 'GET', undefined, signal), i)
  },
  async detail(id, signal) {
    const i = await guard(signal)
    return mapMembershipReviewDetail(
      await client.organization(`/membership/reviews/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      i,
      id,
    )
  },
  async decide(input, signal) {
    const i = await guard(signal)
    const next = validateMembershipDecision(input)
    return mapMembershipDecided(
      await client.organization(`/membership/reviews/${encodeURIComponent(next.id)}`, 'PATCH', next, signal),
      i,
      next,
    )
  },
}
