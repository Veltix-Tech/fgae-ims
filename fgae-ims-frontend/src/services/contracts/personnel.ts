import type { Identity } from './auth'
import { AreaError } from './areas'
import { canReadHr, canReadHrBranch, type HrBranch } from './hr-overview'

export const employmentStatuses = ['ACTIVE', 'ON_LEAVE', 'ENDED'] as const
export type EmploymentStatus = typeof employmentStatuses[number]

export const personnelAccountStatuses = ['ACTIVE', 'SUSPENDED', 'NONE'] as const
export type PersonnelAccountStatus = typeof personnelAccountStatuses[number]

export const canReadPersonnel = canReadHr
export const canReadPersonnelBranch = canReadHrBranch
export const canEditPersonnel = canReadHr
export const canEditPersonnelBranch = canReadHrBranch

export interface PersonnelBranchOption extends HrBranch {
  areaName: string
  state: 'ACTIVE' | 'ARCHIVED'
}

export interface PersonnelDocument {
  id: string
  label: string
  uploadedAt: string
}

export interface PersonnelValues {
  name: string
  jobTitle: string
  department: string
  contactPhone: string
  emergencyContact: string
  branchId: string
  employment: EmploymentStatus
  notes: string
  documents: PersonnelDocument[]
}

export interface PersonnelHistoryEntry {
  id: string
  actorId: string
  actor: string
  at: string
  action: 'UPDATE' | 'TRANSFER' | 'END_EMPLOYMENT' | 'REACTIVATE'
  reason: string
  before: Omit<PersonnelValues, 'documents'> & { documentCount: number }
  after: Omit<PersonnelValues, 'documents'> & { documentCount: number }
}

export interface PersonnelRecord {
  id: string
  name: string
  jobTitle: string
  department: string
  contactPhone: string
  emergencyContact: string
  branchId: string
  branchName: string
  areaId: string
  areaName: string
  employment: EmploymentStatus
  account: PersonnelAccountStatus
  linkedAccount: boolean
  linkedUserId: string | null
  loginEmail: string | null
  notes: string
  documents: PersonnelDocument[]
  needsContact: boolean
  needsJob: boolean
  canEdit: boolean
  version: number
  createdAt: string
  updatedAt: string
  history: PersonnelHistoryEntry[]
}

export interface PersonnelSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  branches: PersonnelBranchOption[]
  records: PersonnelRecord[]
}

export interface PersonnelDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  branches: PersonnelBranchOption[]
  record: PersonnelRecord
}

export interface PersonnelEditInput {
  id: string
  version: number
  name: string
  jobTitle: string
  department: string
  contactPhone: string
  emergencyContact: string
  branchId: string
  employment: EmploymentStatus
  notes: string
  documents: PersonnelDocument[]
  reason: string
  confirmed: boolean
  idempotencyKey: string
}

export type PersonnelBlockCode =
  | 'forbidden'
  | 'inactiveBranch'
  | 'nameRequired'
  | 'invalidPhone'
  | 'invalidJobTitle'
  | 'invalidDepartment'
  | 'invalidEmergencyContact'
  | 'invalidDocuments'
  | 'reasonRequired'
  | 'noChange'
  | 'confirmRequired'
  | null

export interface PersonnelService {
  load(signal?: AbortSignal): Promise<PersonnelSnapshot>
  detail(id: string, signal?: AbortSignal): Promise<PersonnelDetail>
  update(
    input: PersonnelEditInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: PersonnelRecord; snapshot: PersonnelSnapshot; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const phonePattern = /^[+\d][\d\s()-]{6,24}$/
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret', 'birthDate', 'gender'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

function sameDocs(a: readonly PersonnelDocument[], b: readonly PersonnelDocument[]) {
  if (a.length !== b.length) return false
  return a.every((doc, i) => doc.id === b[i]?.id && doc.label === b[i]?.label)
}

export function personnelEditNeedsConfirm(
  input: Pick<PersonnelEditInput, 'branchId' | 'employment'>,
  old: Pick<PersonnelRecord, 'branchId' | 'employment'>,
): boolean {
  return input.branchId !== old.branchId || (old.employment !== 'ENDED' && input.employment === 'ENDED')
}

export function normalizePersonnelEdit(input: PersonnelEditInput, old?: Pick<PersonnelRecord, 'linkedAccount' | 'name'>): PersonnelEditInput {
  return {
    id: input.id.trim(),
    version: input.version,
    name: old?.linkedAccount ? old.name : input.name.trim(),
    jobTitle: input.jobTitle.trim(),
    department: input.department.trim(),
    contactPhone: input.contactPhone.trim(),
    emergencyContact: input.emergencyContact.trim(),
    branchId: input.branchId.trim(),
    employment: input.employment,
    notes: input.notes.trim(),
    documents: input.documents.map(doc => ({ id: doc.id.trim(), label: doc.label.trim(), uploadedAt: doc.uploadedAt })),
    reason: input.reason.trim(),
    confirmed: Boolean(input.confirmed),
    idempotencyKey: input.idempotencyKey,
  }
}

export function personnelEditBlocked(
  input: Omit<PersonnelEditInput, 'idempotencyKey'>,
  old: PersonnelRecord,
  context: { identity: Identity; branches: readonly PersonnelBranchOption[] },
): PersonnelBlockCode {
  const oldBranch = context.branches.find(b => b.id === old.branchId)
  const nextBranch = context.branches.find(b => b.id === input.branchId)
  if (!canEditPersonnel(context.identity) || !oldBranch || !canEditPersonnelBranch(context.identity, oldBranch)) return 'forbidden'
  if (!nextBranch || !canEditPersonnelBranch(context.identity, nextBranch)) return 'forbidden'
  if (input.branchId !== old.branchId && nextBranch.state !== 'ACTIVE') return 'inactiveBranch'

  if (!old.linkedAccount && (input.name.trim().length < 2 || input.name.trim().length > 120)) return 'nameRequired'
  if (input.contactPhone.trim() && !phonePattern.test(input.contactPhone.trim())) return 'invalidPhone'
  if (input.jobTitle.trim().length > 120) return 'invalidJobTitle'
  if (input.department.trim().length > 120) return 'invalidDepartment'
  if (input.emergencyContact.trim().length > 160) return 'invalidEmergencyContact'

  const seenDocs = new Set<string>()
  for (const doc of input.documents) {
    if (!text(doc.id) || seenDocs.has(doc.id) || !text(doc.label) || doc.label.trim().length > 120 || !instant(doc.uploadedAt)) {
      return 'invalidDocuments'
    }
    seenDocs.add(doc.id)
  }

  const sameFields =
    (old.linkedAccount || input.name.trim() === old.name.trim()) &&
    input.jobTitle.trim() === old.jobTitle.trim() &&
    input.department.trim() === old.department.trim() &&
    input.contactPhone.trim() === old.contactPhone.trim() &&
    input.emergencyContact.trim() === old.emergencyContact.trim() &&
    input.branchId === old.branchId &&
    input.employment === old.employment &&
    input.notes.trim() === old.notes.trim() &&
    sameDocs(input.documents, old.documents)

  if (sameFields) return 'noChange'
  if (input.reason.trim().length < 5 || input.reason.trim().length > 500) return 'reasonRequired'
  if (personnelEditNeedsConfirm(input, old) && !input.confirmed) return 'confirmRequired'
  return null
}

export function validatePersonnelEdit(
  input: PersonnelEditInput,
  context?: { identity: Identity; old: PersonnelRecord; branches: readonly PersonnelBranchOption[] },
): PersonnelEditInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n = normalizePersonnelEdit(input, context?.old)
  if (
    !n.id ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !text(n.branchId) ||
    !employmentStatuses.includes(n.employment) ||
    n.jobTitle.length > 120 ||
    n.department.length > 120 ||
    n.emergencyContact.length > 160 ||
    n.notes.length > 500 ||
    n.reason.length > 500 ||
    (n.contactPhone && !phonePattern.test(n.contactPhone)) ||
    !Array.isArray(n.documents) || n.documents.length > 20 ||
    !n.idempotencyKey || n.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')

  if (context) {
    const blocked = personnelEditBlocked(n, context.old, { identity: context.identity, branches: context.branches })
    if (blocked === 'forbidden') throw new AreaError('FORBIDDEN')
    if (blocked === 'inactiveBranch') throw new AreaError('IMPACT_BLOCKED')
    if (blocked) throw new AreaError('VALIDATION')
  }
  return n
}

function validateHistoryValues(v: PersonnelHistoryEntry['before']) {
  return (
    !!v && typeof v === 'object' &&
    text(v.name) &&
    typeof v.jobTitle === 'string' &&
    typeof v.department === 'string' &&
    typeof v.contactPhone === 'string' &&
    typeof v.emergencyContact === 'string' &&
    text(v.branchId) &&
    employmentStatuses.includes(v.employment) &&
    typeof v.notes === 'string' &&
    Number.isSafeInteger(v.documentCount) && v.documentCount >= 0
  )
}

function validateRecord(r: PersonnelRecord, identity: Identity, branchSet: Set<string>): boolean {
  if (
    !r || hasSecretKey(r) || !text(r.id) || !text(r.name) ||
    typeof r.jobTitle !== 'string' || typeof r.department !== 'string' ||
    typeof r.contactPhone !== 'string' || typeof r.emergencyContact !== 'string' ||
    !text(r.branchId) || !branchSet.has(r.branchId) ||
    !text(r.branchName) || !text(r.areaId) || !text(r.areaName) ||
    !canReadPersonnelBranch(identity, { id: r.branchId, areaId: r.areaId, name: r.branchName }) ||
    !employmentStatuses.includes(r.employment) ||
    !personnelAccountStatuses.includes(r.account) ||
    typeof r.linkedAccount !== 'boolean' ||
    !(r.linkedUserId === null || text(r.linkedUserId)) ||
    !(r.loginEmail === null || text(r.loginEmail)) ||
    typeof r.notes !== 'string' ||
    !Array.isArray(r.documents) ||
    typeof r.needsContact !== 'boolean' ||
    typeof r.needsJob !== 'boolean' ||
    r.canEdit !== canEditPersonnelBranch(identity, { id: r.branchId, areaId: r.areaId, name: r.branchName }) ||
    !Number.isSafeInteger(r.version) || r.version < 1 ||
    !instant(r.createdAt) || !instant(r.updatedAt) || Date.parse(r.updatedAt) < Date.parse(r.createdAt) ||
    !Array.isArray(r.history)
  ) return false

  if (r.linkedAccount !== !!r.linkedUserId) return false

  const seenDocs = new Set<string>()
  for (const doc of r.documents) {
    if (!doc || !text(doc.id) || seenDocs.has(doc.id) || !text(doc.label) || !instant(doc.uploadedAt)) return false
    seenDocs.add(doc.id)
  }

  const seenHist = new Set<string>()
  let prev = r.createdAt
  for (const h of r.history) {
    if (
      !h || !text(h.id) || seenHist.has(h.id) || !text(h.actorId) || !text(h.actor) ||
      !instant(h.at) || Date.parse(h.at) < Date.parse(prev) || Date.parse(h.at) > Date.parse(r.updatedAt) ||
      !['UPDATE', 'TRANSFER', 'END_EMPLOYMENT', 'REACTIVATE'].includes(h.action) ||
      !text(h.reason) || !validateHistoryValues(h.before) || !validateHistoryValues(h.after)
    ) return false
    seenHist.add(h.id)
    prev = h.at
  }
  return true
}

function validateBranches(branches: PersonnelBranchOption[], identity: Identity): Set<string> {
  if (!Array.isArray(branches)) return fail()
  const ids = new Set<string>()
  for (const b of branches) {
    if (
      !b || !text(b.id) || ids.has(b.id) || !text(b.areaId) || !text(b.name) ||
      !text(b.areaName) || (b.state !== 'ACTIVE' && b.state !== 'ARCHIVED') ||
      !canReadPersonnelBranch(identity, b)
    ) return fail()
    ids.add(b.id)
  }
  return ids
}

export function mapPersonnel(value: unknown, identity: Identity): PersonnelSnapshot {
  const d = value as PersonnelSnapshot
  if (!d || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !canReadPersonnel(identity) || !Array.isArray(d.records)) {
    return fail()
  }
  const branchSet = validateBranches(d.branches, identity)
  const seen = new Set<string>()
  for (const r of d.records) {
    if (!r || seen.has(r.id) || !validateRecord(r, identity, branchSet)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapPersonnelDetail(value: unknown, identity: Identity, id: string): PersonnelDetail {
  const d = value as PersonnelDetail
  if (!d || d.ownerId !== identity.id || !instant(d.generatedAt) || !canReadPersonnel(identity) || !d.record || d.record.id !== id) {
    return fail()
  }
  const branchSet = validateBranches(d.branches, identity)
  if (!validateRecord(d.record, identity, branchSet)) return fail()
  return { ...d, identity }
}

export function mapPersonnelUpdated(value: unknown, identity: Identity, input: PersonnelEditInput) {
  const d = value as { record: PersonnelRecord; snapshot: PersonnelSnapshot; replayed: boolean }
  const n = validatePersonnelEdit(input)
  if (!d || typeof d.replayed !== 'boolean') return fail()
  const snapshot = mapPersonnel(d.snapshot, identity)
  const branchSet = new Set(snapshot.branches.map(b => b.id))
  const r = d.record
  const last = r?.history.at(-1)
  if (
    !r || !validateRecord(r, identity, branchSet) ||
    r.id !== n.id ||
    r.branchId !== n.branchId ||
    r.employment !== n.employment ||
    r.version !== n.version + 1 ||
    !last || last.actorId !== identity.id || last.reason !== n.reason ||
    !snapshot.records.some(row => row.id === r.id)
  ) return fail()
  return { identity, record: r, snapshot, replayed: d.replayed }
}
