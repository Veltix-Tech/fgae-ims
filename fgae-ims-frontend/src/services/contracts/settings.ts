import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'
import { conflictPolicies, type ConflictPolicy } from './assignments'

export const vmReviewModes = ['PEER_REQUIRED', 'SUPER_ADMIN_ONLY'] as const
export type VmReviewMode = typeof vmReviewModes[number]

export function canManageSettings(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && isGlobalAdmin(identity)
}

export interface PolicySettings {
  vmReviewMode: VmReviewMode
  membershipRenewalEnabled: boolean
  membershipNote: string
  feesEnabled: boolean
  annualFeeMinor: number
  youthFeeMinor: number
  feeRequiredBeforeApproval: boolean
  assignmentConflictPolicy: ConflictPolicy
  version: number
  updatedAt: string
}

export interface PolicyHistoryEntry {
  id: string
  at: string
  actorId: string
  actorName: string
  action: 'SETTINGS_UPDATE'
  reason: string
  summary: string
}

export interface SettingsSnapshot {
  identity: Identity
  ownerId: string
  generatedAt: string
  provisional: true
  settings: PolicySettings
  history: PolicyHistoryEntry[]
}

export interface SettingsUpdateInput {
  version: number
  vmReviewMode: VmReviewMode
  membershipRenewalEnabled: boolean
  membershipNote: string
  feesEnabled: boolean
  annualFeeMinor: number
  youthFeeMinor: number
  feeRequiredBeforeApproval: boolean
  assignmentConflictPolicy: ConflictPolicy
  reason: string
  idempotencyKey: string
}

export interface SettingsService {
  load(signal?: AbortSignal): Promise<SettingsSnapshot>
  update(
    input: SettingsUpdateInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; settings: PolicySettings; history: PolicyHistoryEntry[]; replayed: boolean }>
}

const MAX_ETB_MINOR = 99_999_999_999
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= MAX_ETB_MINOR
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validModes = new Set<VmReviewMode>(vmReviewModes)
const validConflicts = new Set<ConflictPolicy>(conflictPolicies)

export function validateSettingsUpdate(input: SettingsUpdateInput): SettingsUpdateInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: SettingsUpdateInput = {
    version: input.version,
    vmReviewMode: input.vmReviewMode,
    membershipRenewalEnabled: Boolean(input.membershipRenewalEnabled),
    membershipNote: input.membershipNote.trim(),
    feesEnabled: Boolean(input.feesEnabled),
    annualFeeMinor: input.annualFeeMinor,
    youthFeeMinor: input.youthFeeMinor,
    feeRequiredBeforeApproval: Boolean(input.feeRequiredBeforeApproval),
    assignmentConflictPolicy: input.assignmentConflictPolicy,
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !validModes.has(n.vmReviewMode) ||
    !validConflicts.has(n.assignmentConflictPolicy) ||
    n.membershipNote.length > 500 ||
    !money(n.annualFeeMinor) ||
    !money(n.youthFeeMinor) ||
    n.reason.length < 5 || n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return n
}

function validSettings(s: PolicySettings): boolean {
  return (
    !!s && !hasSecretKey(s) &&
    validModes.has(s.vmReviewMode) &&
    typeof s.membershipRenewalEnabled === 'boolean' &&
    typeof s.membershipNote === 'string' &&
    typeof s.feesEnabled === 'boolean' &&
    money(s.annualFeeMinor) &&
    money(s.youthFeeMinor) &&
    typeof s.feeRequiredBeforeApproval === 'boolean' &&
    validConflicts.has(s.assignmentConflictPolicy) &&
    Number.isSafeInteger(s.version) && s.version >= 1 &&
    instant(s.updatedAt)
  )
}

export function mapSettings(value: unknown, identity: Identity): SettingsSnapshot {
  const d = value as SettingsSnapshot
  if (!canManageSettings(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) || !validSettings(d.settings) || !Array.isArray(d.history)) {
    return fail()
  }
  return { ...d, identity }
}

export function mapSettingsSaved(value: unknown, identity: Identity) {
  const d = value as { settings: PolicySettings; history: PolicyHistoryEntry[]; replayed: boolean }
  if (!canManageSettings(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validSettings(d.settings) || !Array.isArray(d.history)) {
    return fail()
  }
  return { identity, settings: d.settings, history: d.history, replayed: d.replayed }
}
