import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const payoutStates = ['APPROVED', 'PROCESSING', 'PAID', 'FAILED'] as const
export type PayoutState = typeof payoutStates[number]

export const payoutChannels = ['BANK_TRANSFER', 'MOBILE_MONEY', 'BRANCH_CASH'] as const
export type PayoutChannel = typeof payoutChannels[number]

export function canReadPayouts(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind),
      ))
  )
}

export function canReadPayoutRecord(
  identity: Identity,
  row: { projectId: string; branchId: string; areaId: string },
): boolean {
  if (!canReadPayouts(identity)) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        g.role === 'FINANCE_OFFICER' &&
        (g.scope.kind === 'global' ||
          (g.scope.kind === 'area' && g.scope.id === row.areaId) ||
          (g.scope.kind === 'branch' && g.scope.id === row.branchId) ||
          (g.scope.kind === 'project' && g.scope.id === row.projectId)),
    )
  )
}

export interface PayoutAttempt {
  id: string
  at: string
  actorId: string
  actorName: string
  channel: PayoutChannel
  reference: string
  status: 'PROCESSING' | 'PAID' | 'FAILED'
  idempotencySuffix: string
  reason: string
  overrideByAdmin: boolean
}

export interface PayoutRecord {
  id: string
  title: string
  projectId: string
  projectName: string
  branchId: string
  branchName: string
  areaId: string
  areaName: string
  budgetId: string | null
  budgetCode: string | null
  budgetTitle: string | null
  volunteerId: string
  volunteerName: string
  approvedBy: string | null
  approvedByName: string | null
  amountMinor: number
  currency: 'ETB'
  state: PayoutState
  version: number
  updatedAt: string
  canDisburse: boolean
  canReconcile: boolean
  selfDisburseBlocked: boolean
  activeIdempotencyKey: string | null
  lastChannel: PayoutChannel | null
  lastReference: string | null
}

export interface PayoutSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  hasDisburseCapability: boolean
  projects: { id: string; name: string }[]
  branches: { id: string; name: string }[]
  records: PayoutRecord[]
}

export interface PayoutDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  hasDisburseCapability: boolean
  record: PayoutRecord
  attempts: PayoutAttempt[]
}

export interface PayoutDisburseInput {
  id: string
  version: number
  channel: PayoutChannel
  reference: string
  reason: string
  idempotencyKey: string
}

export interface PayoutService {
  load(signal?: AbortSignal): Promise<PayoutSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<PayoutDetail>
  disburse(
    input: PayoutDisburseInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: PayoutRecord; attempts: PayoutAttempt[]; replayed: boolean }>
  reconcile(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: PayoutRecord; attempts: PayoutAttempt[] }>
}

const MAX_ETB_MINOR = 99_999_999_999
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= MAX_ETB_MINOR
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStates = new Set<PayoutState>(payoutStates)
const validChannels = new Set<PayoutChannel>(payoutChannels)

export function payoutDisburseBlocked(
  input: { channel: PayoutChannel; reference: string; reason: string },
  record: Pick<PayoutRecord, 'canDisburse' | 'state' | 'selfDisburseBlocked' | 'approvedBy'>,
  identity: Identity,
): 'forbidden' | 'notDisbursable' | 'invalidChannel' | 'referenceInvalid' | 'reasonRequired' | null {
  if (record.state === 'PAID' || record.state === 'PROCESSING') return 'notDisbursable'
  if (!record.canDisburse) return 'forbidden'
  if (!validChannels.has(input.channel)) return 'invalidChannel'
  const ref = input.reference.trim()
  if (ref.length < 3 || ref.length > 80) return 'referenceInvalid'
  const adminOverride = isGlobalAdmin(identity) && record.approvedBy === identity.id
  const reason = input.reason.trim()
  if (adminOverride && (reason.length < 5 || reason.length > 500)) return 'reasonRequired'
  if (reason.length > 500) return 'reasonRequired'
  return null
}

export function validatePayoutDisburse(input: PayoutDisburseInput): PayoutDisburseInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: PayoutDisburseInput = {
    id: input.id.trim(),
    version: input.version,
    channel: input.channel,
    reference: input.reference.trim(),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !text(n.id) ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !validChannels.has(n.channel) ||
    n.reference.length < 3 || n.reference.length > 80 ||
    n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return n
}

function validRecord(r: PayoutRecord, identity: Identity): boolean {
  if (
    !r || hasSecretKey(r) ||
    !text(r.id) || !text(r.title) ||
    !text(r.projectId) || !text(r.projectName) ||
    !text(r.branchId) || !text(r.branchName) ||
    !text(r.areaId) || !text(r.areaName) ||
    !text(r.volunteerId) || !text(r.volunteerName) ||
    !money(r.amountMinor) || r.currency !== 'ETB' ||
    !validStates.has(r.state) ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.updatedAt) ||
    typeof r.canDisburse !== 'boolean' ||
    typeof r.canReconcile !== 'boolean' ||
    typeof r.selfDisburseBlocked !== 'boolean' ||
    !canReadPayoutRecord(identity, r)
  ) return false
  if (r.canDisburse && (r.state === 'PAID' || r.state === 'PROCESSING')) return false
  if (r.selfDisburseBlocked && r.canDisburse && !isGlobalAdmin(identity)) return false
  return true
}

function validAttempts(list: unknown): list is PayoutAttempt[] {
  return (
    Array.isArray(list) &&
    list.every(
      a =>
        a && !hasSecretKey(a) &&
        text(a.id) && instant(a.at) &&
        text(a.actorId) && text(a.actorName) &&
        validChannels.has(a.channel) &&
        text(a.reference) &&
        ['PROCESSING', 'PAID', 'FAILED'].includes(a.status) &&
        text(a.idempotencySuffix) &&
        typeof a.reason === 'string' &&
        typeof a.overrideByAdmin === 'boolean',
    )
  )
}

export function mapPayouts(value: unknown, identity: Identity): PayoutSnapshot {
  const d = value as PayoutSnapshot
  if (!canReadPayouts(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) ||
    typeof d.hasDisburseCapability !== 'boolean' ||
    !Array.isArray(d.projects) || !Array.isArray(d.branches) || !Array.isArray(d.records)
  ) return fail()
  const seen = new Set<string>()
  for (const r of d.records) {
    if (!validRecord(r, identity) || seen.has(r.id)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapPayoutDetail(value: unknown, identity: Identity, id: string): PayoutDetail {
  const d = value as PayoutDetail
  if (!canReadPayouts(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id ||
    !instant(d.generatedAt) ||
    typeof d.hasDisburseCapability !== 'boolean' ||
    !d.record || d.record.id !== id ||
    !validRecord(d.record, identity) ||
    !validAttempts(d.attempts)
  ) return fail()
  return { ...d, identity }
}

export function mapPayoutSaved(value: unknown, identity: Identity, id: string) {
  const d = value as { record: PayoutRecord; attempts: PayoutAttempt[]; replayed: boolean }
  if (!canReadPayouts(identity)) return fail()
  if (
    !d || hasSecretKey(d) || typeof d.replayed !== 'boolean' ||
    !d.record || d.record.id !== id || !validRecord(d.record, identity) ||
    !validAttempts(d.attempts)
  ) return fail()
  return { identity, record: d.record, attempts: d.attempts, replayed: d.replayed }
}

export function mapPayoutReconciled(value: unknown, identity: Identity, id: string) {
  const d = value as { record: PayoutRecord; attempts: PayoutAttempt[] }
  if (!canReadPayouts(identity)) return fail()
  if (
    !d || hasSecretKey(d) ||
    !d.record || d.record.id !== id || !validRecord(d.record, identity) ||
    !validAttempts(d.attempts)
  ) return fail()
  return { identity, record: d.record, attempts: d.attempts }
}
