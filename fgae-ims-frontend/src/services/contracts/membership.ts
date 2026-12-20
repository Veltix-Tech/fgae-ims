import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const membershipStatuses = ['NOT_A_MEMBER', 'APPLIED', 'ACTIVE_MEMBER'] as const
export type MembershipStatus = typeof membershipStatuses[number]

export const membershipReviewStatuses = ['PENDING', 'RETURNED', 'APPROVED', 'REJECTED'] as const
export type MembershipReviewStatus = typeof membershipReviewStatuses[number]

export const membershipPaymentStatuses = ['PENDING', 'SUCCESSFUL', 'FAILED', 'CANCELLED'] as const
export type MembershipPaymentStatus = typeof membershipPaymentStatuses[number]

export function canAssistMembership(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && isGlobalAdmin(identity)
}

export function canReadOwnMembership(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          (g.role === 'VOLUNTEER' || g.role === 'MEMBER') &&
          g.scope.kind === 'self' &&
          g.scope.id === identity.id,
      ))
  )
}

export function canReadMembershipOwner(identity: Identity, ownerId: string): boolean {
  return canReadOwnMembership(identity) && (canAssistMembership(identity) || identity.id === ownerId)
}

export interface MembershipCategory {
  id: string
  name: string
  description: string
  duesMinor: number | null
  currency: 'ETB'
  renewalEnabled: boolean
  expiryMonths: number | null
  requiresDocuments: boolean
  active: boolean
}

export interface MembershipConfig {
  version: string
  provisional: boolean
  categories: MembershipCategory[]
}

export interface MembershipBranchOption {
  id: string
  areaId: string
  name: string
  state: 'ACTIVE' | 'ARCHIVED'
}

export interface MembershipOwnerOption {
  id: string
  name: string
  email: string
  status: MembershipStatus
  review: MembershipReviewStatus | null
  isVolunteer: boolean
}

export interface MembershipDocument {
  id: string
  label: string
  uploadedAt: string
}

export interface MembershipHistoryEntry {
  id: string
  kind?: 'APPLICATION' | 'RENEWAL'
  status: MembershipReviewStatus
  at: string
  actorName: string
  note: string
  category: string | null
  assistedBy: string | null
  assistanceReason: string | null
}

export interface MembershipPaymentEntry {
  id: string
  amountMinor: number
  state: MembershipPaymentStatus
  at: string
}

export interface MembershipRecord {
  id: string
  ownerId: string
  ownerName: string
  ownerEmail: string
  isVolunteer: boolean
  status: MembershipStatus
  review: MembershipReviewStatus | null
  categoryId: string | null
  category: string | null
  duesMinor: number | null
  expiresAt: string | null
  renewalEligible: boolean
  branchId: string | null
  branchName: string | null
  contactPhone: string
  statement: string
  documents: MembershipDocument[]
  latestReviewerNote: string
  canApply: boolean
  canCorrect: boolean
  canRenew: boolean
  version: number
  updatedAt: string
  history: MembershipHistoryEntry[]
  payments: MembershipPaymentEntry[]
}

export interface MembershipSnapshot {
  identity: Identity
  ownerId: string
  targetOwnerId: string
  generatedAt: string
  config: MembershipConfig
  branches: MembershipBranchOption[]
  eligibleOwners: MembershipOwnerOption[]
  record: MembershipRecord
}

export interface MembershipApplyInput {
  targetOwnerId: string
  categoryId: string
  branchId: string
  contactPhone: string
  statement: string
  documents: MembershipDocument[]
  assistanceReason: string
  acknowledged: boolean
  configVersion: string
  idempotencyKey: string
}

export interface MembershipCorrectInput {
  id: string
  version: number
  categoryId: string
  branchId: string
  contactPhone: string
  statement: string
  documents: MembershipDocument[]
  correctionNote: string
  assistanceReason: string
  acknowledged: boolean
  configVersion: string
  idempotencyKey: string
}

export interface MembershipRenewInput {
  targetOwnerId: string
  version: number
  categoryId: string
  branchId: string
  contactPhone: string
  statement: string
  documents: MembershipDocument[]
  assistanceReason: string
  acknowledged: boolean
  configVersion: string
  idempotencyKey: string
}

export type MembershipBlockCode =
  | 'forbidden'
  | 'alreadyApplied'
  | 'notReturned'
  | 'renewalUnavailable'
  | 'invalidCategory'
  | 'invalidBranch'
  | 'invalidPhone'
  | 'statementRequired'
  | 'correctionNoteRequired'
  | 'invalidDocuments'
  | 'assistanceReasonRequired'
  | 'acknowledgementRequired'
  | 'configChanged'
  | null

export interface MembershipService {
  load(targetOwnerId?: string, signal?: AbortSignal): Promise<MembershipSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<MembershipSnapshot>
  apply(
    input: MembershipApplyInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }>
  correct(
    input: MembershipCorrectInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }>
  renew(
    input: MembershipRenewInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0
const phonePattern = /^[+\d][\d\s()-]{6,24}$/
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret', 'birthDate', 'gender'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

export function canSubmitMembershipApplication(record: Pick<MembershipRecord, 'status' | 'review'>): boolean {
  return record.status === 'NOT_A_MEMBER' || (record.status === 'APPLIED' && record.review === 'REJECTED')
}

export function canCorrectMembershipApplication(record: Pick<MembershipRecord, 'status' | 'review'>): boolean {
  return record.status === 'APPLIED' && record.review === 'RETURNED'
}

export function canSubmitMembershipRenewal(record: Pick<MembershipRecord, 'status' | 'review' | 'renewalEligible'>): boolean {
  return record.status === 'ACTIVE_MEMBER' && record.renewalEligible && record.review !== 'PENDING'
}

function normalizeDocuments(docs: MembershipDocument[]): MembershipDocument[] {
  return docs.map(doc => ({ id: doc.id.trim(), label: doc.label.trim(), uploadedAt: doc.uploadedAt }))
}

function validateDocuments(docs: MembershipDocument[], required: boolean): boolean {
  if (!Array.isArray(docs) || docs.length > 10) return false
  const seenDocs = new Set<string>()
  for (const doc of docs) {
    if (!text(doc.id) || seenDocs.has(doc.id) || !text(doc.label) || doc.label.trim().length > 120 || !instant(doc.uploadedAt)) {
      return false
    }
    seenDocs.add(doc.id)
  }
  return !required || docs.length > 0
}

export function normalizeMembershipApply(input: MembershipApplyInput): MembershipApplyInput {
  return {
    targetOwnerId: input.targetOwnerId.trim(),
    categoryId: input.categoryId.trim(),
    branchId: input.branchId.trim(),
    contactPhone: input.contactPhone.trim(),
    statement: input.statement.trim(),
    documents: normalizeDocuments(input.documents),
    assistanceReason: input.assistanceReason.trim(),
    acknowledged: Boolean(input.acknowledged),
    configVersion: input.configVersion.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function normalizeMembershipCorrect(input: MembershipCorrectInput): MembershipCorrectInput {
  return {
    id: input.id.trim(),
    version: input.version,
    categoryId: input.categoryId.trim(),
    branchId: input.branchId.trim(),
    contactPhone: input.contactPhone.trim(),
    statement: input.statement.trim(),
    documents: normalizeDocuments(input.documents),
    correctionNote: input.correctionNote.trim(),
    assistanceReason: input.assistanceReason.trim(),
    acknowledged: Boolean(input.acknowledged),
    configVersion: input.configVersion.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function normalizeMembershipRenew(input: MembershipRenewInput): MembershipRenewInput {
  return {
    targetOwnerId: input.targetOwnerId.trim(),
    version: input.version,
    categoryId: input.categoryId.trim(),
    branchId: input.branchId.trim(),
    contactPhone: input.contactPhone.trim(),
    statement: input.statement.trim(),
    documents: normalizeDocuments(input.documents),
    assistanceReason: input.assistanceReason.trim(),
    acknowledged: Boolean(input.acknowledged),
    configVersion: input.configVersion.trim(),
    idempotencyKey: input.idempotencyKey,
  }
}

export function membershipApplyBlocked(
  input: Omit<MembershipApplyInput, 'idempotencyKey'>,
  context: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipBlockCode {
  if (!canReadMembershipOwner(context.identity, input.targetOwnerId)) return 'forbidden'
  if (input.targetOwnerId !== context.record.ownerId) return 'forbidden'
  if (input.configVersion !== context.config.version) return 'configChanged'
  if (!canSubmitMembershipApplication(context.record)) return 'alreadyApplied'

  const category = context.config.categories.find(c => c.id === input.categoryId && c.active)
  if (!category) return 'invalidCategory'

  const branch = context.branches.find(b => b.id === input.branchId && b.state === 'ACTIVE')
  if (!branch) return 'invalidBranch'

  if (input.contactPhone.trim() && !phonePattern.test(input.contactPhone.trim())) return 'invalidPhone'
  if (input.statement.trim().length < 10 || input.statement.trim().length > 500) return 'statementRequired'
  if (!validateDocuments(input.documents, category.requiresDocuments)) return 'invalidDocuments'
  if (input.targetOwnerId !== context.identity.id && (input.assistanceReason.trim().length < 5 || input.assistanceReason.trim().length > 500)) {
    return 'assistanceReasonRequired'
  }
  if (!input.acknowledged) return 'acknowledgementRequired'
  return null
}

export function membershipCorrectBlocked(
  input: Omit<MembershipCorrectInput, 'idempotencyKey'>,
  context: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipBlockCode {
  if (!canReadMembershipOwner(context.identity, context.record.ownerId)) return 'forbidden'
  if (input.id !== context.record.id) return 'forbidden'
  if (input.configVersion !== context.config.version) return 'configChanged'
  if (!canCorrectMembershipApplication(context.record)) return 'notReturned'

  const category = context.config.categories.find(c => c.id === input.categoryId && c.active)
  if (!category) return 'invalidCategory'

  const branch = context.branches.find(b => b.id === input.branchId && b.state === 'ACTIVE')
  if (!branch) return 'invalidBranch'

  if (input.contactPhone.trim() && !phonePattern.test(input.contactPhone.trim())) return 'invalidPhone'
  if (input.statement.trim().length < 10 || input.statement.trim().length > 500) return 'statementRequired'
  if (input.correctionNote.trim().length < 5 || input.correctionNote.trim().length > 500) return 'correctionNoteRequired'
  if (!validateDocuments(input.documents, category.requiresDocuments)) return 'invalidDocuments'
  if (context.record.ownerId !== context.identity.id && (input.assistanceReason.trim().length < 5 || input.assistanceReason.trim().length > 500)) {
    return 'assistanceReasonRequired'
  }
  if (!input.acknowledged) return 'acknowledgementRequired'
  return null
}

export function membershipRenewBlocked(
  input: Omit<MembershipRenewInput, 'idempotencyKey'>,
  context: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipBlockCode {
  if (!canReadMembershipOwner(context.identity, input.targetOwnerId)) return 'forbidden'
  if (input.targetOwnerId !== context.record.ownerId) return 'forbidden'
  if (input.configVersion !== context.config.version) return 'configChanged'
  if (!canSubmitMembershipRenewal(context.record)) return 'renewalUnavailable'

  const category = context.config.categories.find(c => c.id === input.categoryId && c.active && c.renewalEnabled)
  if (!category) return 'invalidCategory'

  const branch = context.branches.find(b => b.id === input.branchId && b.state === 'ACTIVE')
  if (!branch) return 'invalidBranch'

  if (input.contactPhone.trim() && !phonePattern.test(input.contactPhone.trim())) return 'invalidPhone'
  if (input.statement.trim().length < 10 || input.statement.trim().length > 500) return 'statementRequired'
  if (!validateDocuments(input.documents, category.requiresDocuments)) return 'invalidDocuments'
  if (input.targetOwnerId !== context.identity.id && (input.assistanceReason.trim().length < 5 || input.assistanceReason.trim().length > 500)) {
    return 'assistanceReasonRequired'
  }
  if (!input.acknowledged) return 'acknowledgementRequired'
  return null
}

function throwBlocked(blocked: MembershipBlockCode): never {
  if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
  if (blocked === 'alreadyApplied' || blocked === 'notReturned' || blocked === 'renewalUnavailable' || blocked === 'configChanged') {
    throw new AreaError('CONFLICT')
  }
  throw new AreaError('VALIDATION')
}

export function validateMembershipApply(
  input: MembershipApplyInput,
  context?: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipApplyInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n = normalizeMembershipApply(input)
  if (
    !text(n.targetOwnerId) || !text(n.categoryId) || !text(n.branchId) || !text(n.configVersion) ||
    (n.contactPhone && !phonePattern.test(n.contactPhone)) ||
    n.statement.length > 500 || n.assistanceReason.length > 500 ||
    !Array.isArray(n.documents) || n.documents.length > 10 ||
    !n.idempotencyKey || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  if (context) {
    const blocked = membershipApplyBlocked(n, context)
    if (blocked) throwBlocked(blocked)
  }
  return n
}

export function validateMembershipCorrect(
  input: MembershipCorrectInput,
  context?: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipCorrectInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n = normalizeMembershipCorrect(input)
  if (
    !text(n.id) || !Number.isSafeInteger(n.version) || n.version < 1 ||
    !text(n.categoryId) || !text(n.branchId) || !text(n.configVersion) ||
    (n.contactPhone && !phonePattern.test(n.contactPhone)) ||
    n.statement.length > 500 || n.correctionNote.length > 500 || n.assistanceReason.length > 500 ||
    !Array.isArray(n.documents) || n.documents.length > 10 ||
    !n.idempotencyKey || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  if (context) {
    const blocked = membershipCorrectBlocked(n, context)
    if (blocked) throwBlocked(blocked)
  }
  return n
}

export function validateMembershipRenew(
  input: MembershipRenewInput,
  context?: {
    identity: Identity
    record: MembershipRecord
    config: MembershipConfig
    branches: readonly MembershipBranchOption[]
  },
): MembershipRenewInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n = normalizeMembershipRenew(input)
  if (
    !text(n.targetOwnerId) || !Number.isSafeInteger(n.version) || n.version < 1 ||
    !text(n.categoryId) || !text(n.branchId) || !text(n.configVersion) ||
    (n.contactPhone && !phonePattern.test(n.contactPhone)) ||
    n.statement.length > 500 || n.assistanceReason.length > 500 ||
    !Array.isArray(n.documents) || n.documents.length > 10 ||
    !n.idempotencyKey || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  if (context) {
    const blocked = membershipRenewBlocked(n, context)
    if (blocked) throwBlocked(blocked)
  }
  return n
}

function validateConfig(config: MembershipConfig) {
  if (!config || !text(config.version) || typeof config.provisional !== 'boolean' || !Array.isArray(config.categories)) return false
  const ids = new Set<string>()
  for (const cat of config.categories) {
    if (
      !cat || hasSecretKey(cat) || !text(cat.id) || ids.has(cat.id) || !text(cat.name) ||
      typeof cat.description !== 'string' ||
      !(cat.duesMinor === null || money(cat.duesMinor)) ||
      cat.currency !== 'ETB' ||
      typeof cat.renewalEnabled !== 'boolean' ||
      !(cat.expiryMonths === null || (Number.isSafeInteger(cat.expiryMonths) && cat.expiryMonths > 0)) ||
      typeof cat.requiresDocuments !== 'boolean' ||
      typeof cat.active !== 'boolean'
    ) return false
    ids.add(cat.id)
  }
  return true
}

function validateRecord(r: MembershipRecord, identity: Identity, targetOwnerId: string): boolean {
  if (
    !r || hasSecretKey(r) || !text(r.id) || !text(r.ownerId) ||
    r.ownerId !== targetOwnerId ||
    !canReadMembershipOwner(identity, r.ownerId) ||
    !text(r.ownerName) || !text(r.ownerEmail) ||
    typeof r.isVolunteer !== 'boolean' ||
    !membershipStatuses.includes(r.status) ||
    !(r.review === null || membershipReviewStatuses.includes(r.review)) ||
    !(r.categoryId === null || text(r.categoryId)) ||
    !(r.category === null || text(r.category)) ||
    !(r.duesMinor === null || money(r.duesMinor)) ||
    !(r.expiresAt === null || instant(r.expiresAt)) ||
    typeof r.renewalEligible !== 'boolean' ||
    !(r.branchId === null || text(r.branchId)) ||
    !(r.branchName === null || text(r.branchName)) ||
    typeof r.contactPhone !== 'string' || typeof r.statement !== 'string' ||
    !Array.isArray(r.documents) || typeof r.latestReviewerNote !== 'string' ||
    typeof r.canApply !== 'boolean' ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.updatedAt) ||
    !Array.isArray(r.history) || !Array.isArray(r.payments)
  ) return false

  if (r.canCorrect !== undefined && typeof r.canCorrect !== 'boolean') return false
  if (r.canRenew !== undefined && typeof r.canRenew !== 'boolean') return false

  const seenDocs = new Set<string>()
  for (const doc of r.documents) {
    if (!doc || !text(doc.id) || seenDocs.has(doc.id) || !text(doc.label) || !instant(doc.uploadedAt)) return false
    seenDocs.add(doc.id)
  }

  const seenHist = new Set<string>()
  for (const h of r.history) {
    if (
      !h || !text(h.id) || seenHist.has(h.id) ||
      !(h.kind === undefined || h.kind === 'APPLICATION' || h.kind === 'RENEWAL') ||
      !membershipReviewStatuses.includes(h.status) ||
      !instant(h.at) || !text(h.actorName) ||
      typeof h.note !== 'string' ||
      !(h.category === null || text(h.category)) ||
      !(h.assistedBy === null || text(h.assistedBy)) ||
      !(h.assistanceReason === null || text(h.assistanceReason))
    ) return false
    seenHist.add(h.id)
  }

  const seenPay = new Set<string>()
  for (const p of r.payments) {
    if (
      !p || !text(p.id) || seenPay.has(p.id) ||
      !money(p.amountMinor) || p.amountMinor === 0 ||
      !membershipPaymentStatuses.includes(p.state) ||
      !instant(p.at)
    ) return false
    seenPay.add(p.id)
  }

  return money(r.payments.reduce((sum, p) => sum + p.amountMinor, 0))
}

export function mapMembership(value: unknown, identity: Identity, requestedOwnerId?: string): MembershipSnapshot {
  const d = value as MembershipSnapshot
  if (!canReadOwnMembership(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || !text(d.targetOwnerId) ||
    !canReadMembershipOwner(identity, d.targetOwnerId) ||
    (requestedOwnerId && d.targetOwnerId !== requestedOwnerId) ||
    !instant(d.generatedAt) ||
    !validateConfig(d.config) ||
    !Array.isArray(d.branches) ||
    !Array.isArray(d.eligibleOwners) ||
    !validateRecord(d.record, identity, d.targetOwnerId)
  ) return fail()

  const branchIds = new Set<string>()
  for (const b of d.branches) {
    if (!b || !text(b.id) || branchIds.has(b.id) || !text(b.areaId) || !text(b.name) || (b.state !== 'ACTIVE' && b.state !== 'ARCHIVED')) {
      return fail()
    }
    branchIds.add(b.id)
  }

  const ownerIds = new Set<string>()
  for (const o of d.eligibleOwners) {
    if (
      !o || hasSecretKey(o) || !text(o.id) || ownerIds.has(o.id) || !text(o.name) || !text(o.email) ||
      !membershipStatuses.includes(o.status) ||
      !(o.review === null || membershipReviewStatuses.includes(o.review)) ||
      typeof o.isVolunteer !== 'boolean' ||
      (!canAssistMembership(identity) && o.id !== identity.id)
    ) return fail()
    ownerIds.add(o.id)
  }

  const normalizedRecord: MembershipRecord = {
    ...d.record,
    canCorrect: d.record.canCorrect ?? canCorrectMembershipApplication(d.record),
    canRenew: d.record.canRenew ?? canSubmitMembershipRenewal(d.record),
  }

  return { ...d, identity, record: normalizedRecord }
}

export function mapMembershipDetail(value: unknown, identity: Identity, id: string): MembershipSnapshot {
  const snapshot = mapMembership(value, identity)
  if (snapshot.record.id !== id) return fail()
  return snapshot
}

export function mapMembershipApplied(value: unknown, identity: Identity, input: MembershipApplyInput) {
  const d = value as { record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }
  const n = validateMembershipApply(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapMembership(d.snapshot, identity, n.targetOwnerId)
  const r = d.record
  const last = r?.history.at(-1)
  if (
    !r || !validateRecord(r, identity, n.targetOwnerId) ||
    r.ownerId !== n.targetOwnerId ||
    r.status !== 'APPLIED' || r.review !== 'PENDING' ||
    r.categoryId !== n.categoryId || r.branchId !== n.branchId ||
    !last || last.status !== 'PENDING' ||
    snapshot.record.id !== r.id
  ) return fail()
  return { identity, record: snapshot.record, snapshot, replayed: d.replayed }
}

export function mapMembershipCorrected(value: unknown, identity: Identity, input: MembershipCorrectInput) {
  const d = value as { record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }
  const n = validateMembershipCorrect(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapMembership(d.snapshot, identity)
  const r = d.record
  const last = r?.history.at(-1)
  if (
    !r || !validateRecord(r, identity, snapshot.targetOwnerId) ||
    r.id !== n.id ||
    r.version !== n.version + 1 ||
    r.status !== 'APPLIED' || r.review !== 'PENDING' ||
    r.categoryId !== n.categoryId || r.branchId !== n.branchId ||
    !last || last.status !== 'PENDING' ||
    snapshot.record.id !== r.id
  ) return fail()
  return { identity, record: snapshot.record, snapshot, replayed: d.replayed }
}

export function mapMembershipRenewed(value: unknown, identity: Identity, input: MembershipRenewInput) {
  const d = value as { record: MembershipRecord; snapshot: MembershipSnapshot; replayed: boolean }
  const n = validateMembershipRenew(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapMembership(d.snapshot, identity, n.targetOwnerId)
  const r = d.record
  const last = r?.history.at(-1)
  if (
    !r || !validateRecord(r, identity, n.targetOwnerId) ||
    r.ownerId !== n.targetOwnerId ||
    r.version !== n.version + 1 ||
    r.status !== 'ACTIVE_MEMBER' || r.review !== 'PENDING' ||
    r.categoryId !== n.categoryId || r.branchId !== n.branchId ||
    !last || last.status !== 'PENDING' || last.kind !== 'RENEWAL' ||
    snapshot.record.id !== r.id
  ) return fail()
  return { identity, record: snapshot.record, snapshot, replayed: d.replayed }
}
