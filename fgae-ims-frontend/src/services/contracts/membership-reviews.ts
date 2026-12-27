import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'
import type { MembershipRecord, MembershipReviewStatus, MembershipStatus } from './membership'

export const membershipReviewActions = ['APPROVE', 'RETURN', 'REJECT'] as const
export type MembershipReviewAction = typeof membershipReviewActions[number]

export function canReadMembershipReviews(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => g.role === 'VOLUNTEER_MANAGER' && ['global', 'area', 'branch'].includes(g.scope.kind),
      ))
  )
}

export function canReviewMembershipBranch(
  identity: Identity,
  branch: { id: string; areaId: string },
): boolean {
  if (!canReadMembershipReviews(identity)) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        g.role === 'VOLUNTEER_MANAGER' &&
        (g.scope.kind === 'global' ||
          (g.scope.kind === 'branch' && g.scope.id === branch.id) ||
          (g.scope.kind === 'area' && g.scope.id === branch.areaId)),
    )
  )
}

export interface MembershipReviewItem extends MembershipRecord {
  areaId: string
  areaName: string
  canDecide: boolean
  lastKind: 'APPLICATION' | 'RENEWAL'
}

export interface MembershipReviewSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  branches: { id: string; areaId: string; name: string }[]
  records: MembershipReviewItem[]
}

export interface MembershipReviewDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  record: MembershipReviewItem
}

export interface MembershipDecisionInput {
  id: string
  version: number
  action: MembershipReviewAction
  reason: string
  idempotencyKey: string
}

export type MembershipDecisionBlock =
  | 'forbidden'
  | 'notPending'
  | 'reasonRequired'
  | 'invalidAction'
  | null

export interface MembershipReviewService {
  load(signal?: AbortSignal): Promise<MembershipReviewSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<MembershipReviewDetail>
  decide(
    input: MembershipDecisionInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: MembershipReviewItem; snapshot: MembershipReviewSnapshot; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret', 'birthDate', 'gender'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStatuses = new Set<MembershipStatus>(['NOT_A_MEMBER', 'APPLIED', 'ACTIVE_MEMBER'])
const validReviews = new Set<MembershipReviewStatus>(['PENDING', 'RETURNED', 'APPROVED', 'REJECTED'])

export function membershipDecisionBlocked(
  input: Omit<MembershipDecisionInput, 'idempotencyKey'>,
  record: Pick<MembershipReviewItem, 'review' | 'canDecide'>,
): MembershipDecisionBlock {
  if (!record.canDecide) return 'forbidden'
  if (record.review !== 'PENDING') return 'notPending'
  if (!membershipReviewActions.includes(input.action)) return 'invalidAction'
  const reason = input.reason.trim()
  if ((input.action === 'RETURN' || input.action === 'REJECT') && (reason.length < 5 || reason.length > 500)) {
    return 'reasonRequired'
  }
  if (reason.length > 500) return 'reasonRequired'
  return null
}

export function validateMembershipDecision(
  input: MembershipDecisionInput,
  record?: Pick<MembershipReviewItem, 'review' | 'canDecide'>,
): MembershipDecisionInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: MembershipDecisionInput = {
    id: input.id.trim(),
    version: input.version,
    action: input.action,
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !text(n.id) ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !membershipReviewActions.includes(n.action) ||
    n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  if (record) {
    const blocked = membershipDecisionBlocked(n, record)
    if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
    if (blocked === 'notPending') throw new AreaError('CONFLICT')
    if (blocked) throw new AreaError('VALIDATION')
  }
  return n
}

function validateItem(r: MembershipReviewItem, identity: Identity): boolean {
  if (
    !r || hasSecretKey(r) ||
    !text(r.id) || !text(r.ownerId) || !text(r.ownerName) || !text(r.ownerEmail) ||
    typeof r.isVolunteer !== 'boolean' ||
    !validStatuses.has(r.status) ||
    !(r.review === null || validReviews.has(r.review)) ||
    !text(r.branchId) || !text(r.branchName) ||
    !text(r.areaId) || !text(r.areaName) ||
    !canReviewMembershipBranch(identity, { id: r.branchId, areaId: r.areaId }) ||
    !(r.lastKind === 'APPLICATION' || r.lastKind === 'RENEWAL') ||
    typeof r.canDecide !== 'boolean' ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.updatedAt) ||
    !Array.isArray(r.documents) || !Array.isArray(r.history) || !Array.isArray(r.payments)
  ) return false
  if (r.canDecide && r.review !== 'PENDING') return false
  return true
}

export function mapMembershipReviews(value: unknown, identity: Identity): MembershipReviewSnapshot {
  const d = value as MembershipReviewSnapshot
  if (!canReadMembershipReviews(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) || !Array.isArray(d.branches) || !Array.isArray(d.records)
  ) return fail()
  for (const b of d.branches) {
    if (!b || !text(b.id) || !text(b.areaId) || !text(b.name) || !canReviewMembershipBranch(identity, b)) return fail()
  }
  const seen = new Set<string>()
  for (const r of d.records) {
    if (!r || seen.has(r.id) || !validateItem(r, identity)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapMembershipReviewDetail(value: unknown, identity: Identity, id: string): MembershipReviewDetail {
  const d = value as MembershipReviewDetail
  if (!canReadMembershipReviews(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) || !d.record || d.record.id !== id) {
    return fail()
  }
  if (!validateItem(d.record, identity)) return fail()
  return { ...d, identity }
}

export function mapMembershipDecided(value: unknown, identity: Identity, input: MembershipDecisionInput) {
  const d = value as { record: MembershipReviewItem; snapshot: MembershipReviewSnapshot; replayed: boolean }
  const n = validateMembershipDecision(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapMembershipReviews(d.snapshot, identity)
  const r = d.record
  const expectedReview: MembershipReviewStatus =
    n.action === 'APPROVE' ? 'APPROVED' : n.action === 'RETURN' ? 'RETURNED' : 'REJECTED'
  if (
    !r || !validateItem(r, identity) ||
    r.id !== n.id ||
    r.version !== n.version + 1 ||
    r.review !== expectedReview ||
    (n.action === 'APPROVE' && r.status !== 'ACTIVE_MEMBER') ||
    !snapshot.records.some(row => row.id === r.id)
  ) return fail()
  return { identity, record: r, snapshot, replayed: d.replayed }
}
