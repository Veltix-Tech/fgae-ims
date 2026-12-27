import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const paymentStates = ['PENDING', 'SUCCESSFUL', 'FAILED', 'CANCELLED'] as const
export type PaymentState = typeof paymentStates[number]

export const paymentChannels = ['MOBILE_MONEY', 'BANK_TRANSFER'] as const
export type PaymentChannel = typeof paymentChannels[number]

export type PaymentVariant = 'global' | 'finance' | 'own'

export function canReadPayments(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind)) ||
          ((g.role === 'VOLUNTEER' || g.role === 'MEMBER') && g.scope.kind === 'self' && g.scope.id === identity.id),
      ))
  )
}

export function canInitiatePayment(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g => (g.role === 'VOLUNTEER' || g.role === 'MEMBER') && g.scope.kind === 'self' && g.scope.id === identity.id,
      ))
  )
}

export function paymentVariant(identity: Identity): PaymentVariant {
  if (isGlobalAdmin(identity)) return 'global'
  if (identity.grants.some(g => g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch', 'project'].includes(g.scope.kind))) {
    return 'finance'
  }
  return 'own'
}

export function canReadPaymentRecord(
  identity: Identity,
  row: { payerId: string; branchId: string; areaId: string; projectId: string },
): boolean {
  if (!canReadPayments(identity)) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        ((g.role === 'VOLUNTEER' || g.role === 'MEMBER') &&
          g.scope.kind === 'self' &&
          g.scope.id === identity.id &&
          row.payerId === identity.id) ||
        (g.role === 'FINANCE_OFFICER' &&
          (g.scope.kind === 'global' ||
            (g.scope.kind === 'area' && g.scope.id === row.areaId) ||
            (g.scope.kind === 'branch' && g.scope.id === row.branchId) ||
            (g.scope.kind === 'project' && g.scope.id === row.projectId))),
    )
  )
}

export interface PaymentRecord {
  id: string
  title: string
  feeCode: string
  payerId: string
  payerName: string
  projectId: string
  projectName: string
  branchId: string
  branchName: string
  areaId: string
  areaName: string
  amountMinor: number
  currency: 'ETB'
  state: PaymentState
  channel: PaymentChannel
  providerRef: string | null
  receiptNumber: string | null
  confirmedAt: string | null
  version: number
  updatedAt: string
  canVerify: boolean
}

export interface PaymentTotals {
  count: number
  confirmedMinor: number
  pendingMinor: number
}

export interface PaymentSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  variant: PaymentVariant
  canInitiate: boolean
  totals: PaymentTotals
  branches: { id: string; name: string }[]
  records: PaymentRecord[]
}

export interface FeeOption {
  code: string
  title: string
  description: string
  amountMinor: number
  currency: 'ETB'
  provisional: true
}

export interface PaymentSummaryOptions {
  identity: Identity
  ownerId: string
  generatedAt: string
  provisional: true
  branchId: string
  branchName: string
  fees: FeeOption[]
  channels: PaymentChannel[]
}

export interface PaymentDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  variant: PaymentVariant
  record: PaymentRecord
}

export interface PaymentCreateInput {
  feeCode: string
  channel: PaymentChannel
  acknowledged: boolean
  idempotencyKey: string
}

export interface PaymentService {
  load(signal?: AbortSignal): Promise<PaymentSnapshot>
  summary(signal?: AbortSignal): Promise<PaymentSummaryOptions>
  detail(id: string, signal?: AbortSignal): Promise<PaymentDetail>
  initiate(
    input: PaymentCreateInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: PaymentRecord; replayed: boolean }>
  verify(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: PaymentRecord }>
}

const MAX_ETB_MINOR = 99_999_999_999
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= MAX_ETB_MINOR
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStates = new Set<PaymentState>(paymentStates)
const validChannels = new Set<PaymentChannel>(paymentChannels)

export function validatePaymentCreate(input: PaymentCreateInput): PaymentCreateInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: PaymentCreateInput = {
    feeCode: input.feeCode.trim(),
    channel: input.channel,
    acknowledged: Boolean(input.acknowledged),
    idempotencyKey: input.idempotencyKey,
  }
  if (!text(n.feeCode) || !validChannels.has(n.channel) || !n.acknowledged || !text(n.idempotencyKey) || n.idempotencyKey.length > 100) {
    throw new AreaError('VALIDATION')
  }
  return n
}

function validRecord(r: PaymentRecord, identity: Identity): boolean {
  if (
    !r || hasSecretKey(r) ||
    !text(r.id) || !text(r.title) || !text(r.feeCode) ||
    !text(r.payerId) || !text(r.payerName) ||
    !text(r.projectId) || !text(r.projectName) ||
    !text(r.branchId) || !text(r.branchName) ||
    !text(r.areaId) || !text(r.areaName) ||
    !money(r.amountMinor) || r.amountMinor <= 0 ||
    r.currency !== 'ETB' ||
    !validStates.has(r.state) ||
    !validChannels.has(r.channel) ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.updatedAt) ||
    typeof r.canVerify !== 'boolean' ||
    !canReadPaymentRecord(identity, r)
  ) return false
  // P08 / J07: Receipt numbers exist ONLY on provider-confirmed SUCCESSFUL payments.
  if (r.state !== 'SUCCESSFUL' && r.receiptNumber !== null) return false
  if (r.state === 'SUCCESSFUL' && (!text(r.receiptNumber) || !instant(r.confirmedAt))) return false
  return true
}

export function mapPayments(value: unknown, identity: Identity): PaymentSnapshot {
  const d = value as PaymentSnapshot
  if (!canReadPayments(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) ||
    d.canInitiate !== canInitiatePayment(identity) ||
    !d.totals ||
    d.totals.count !== d.records?.length ||
    !money(d.totals.confirmedMinor) ||
    !money(d.totals.pendingMinor) ||
    !Array.isArray(d.branches) || !Array.isArray(d.records)
  ) return fail()
  const seen = new Set<string>()
  for (const r of d.records) {
    if (!validRecord(r, identity) || seen.has(r.id)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapPaymentSummary(value: unknown, identity: Identity): PaymentSummaryOptions {
  const d = value as PaymentSummaryOptions
  if (!canInitiatePayment(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) ||
    !text(d.branchId) || !text(d.branchName) ||
    !Array.isArray(d.fees) || !Array.isArray(d.channels) ||
    !d.fees.every(f => f && text(f.code) && text(f.title) && money(f.amountMinor) && f.amountMinor > 0 && f.currency === 'ETB') ||
    !d.channels.every(ch => validChannels.has(ch))
  ) return fail()
  return { ...d, identity }
}

export function mapPaymentDetail(value: unknown, identity: Identity, id: string): PaymentDetail {
  const d = value as PaymentDetail
  if (!canReadPayments(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) || !d.record || d.record.id !== id || !validRecord(d.record, identity)) {
    return fail()
  }
  return { ...d, identity }
}

export function mapPaymentInitiated(value: unknown, identity: Identity) {
  const d = value as { record: PaymentRecord; replayed: boolean }
  if (!canInitiatePayment(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !d.record || !validRecord(d.record, identity)) {
    return fail()
  }
  // Initiation must NEVER invent instant SUCCESSFUL status without provider confirmation.
  if (d.record.state === 'SUCCESSFUL') return fail()
  return { identity, record: d.record, replayed: d.replayed }
}

export function mapPaymentVerified(value: unknown, identity: Identity, id: string) {
  const d = value as { record: PaymentRecord }
  if (!canReadPayments(identity)) return fail()
  if (!d || hasSecretKey(d) || !d.record || d.record.id !== id || !validRecord(d.record, identity)) {
    return fail()
  }
  return { identity, record: d.record }
}
