import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const budgetStatuses = ['ACTIVE', 'FROZEN', 'CLOSED'] as const
export type BudgetStatus = typeof budgetStatuses[number]
export type BudgetHistoryAction = 'CREATE' | 'UPDATE' | 'FREEZE' | 'CLOSE' | 'REOPEN'

export function canWriteBudgets(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && isGlobalAdmin(identity)
}

export function canReadBudgets(identity: Identity): boolean {
  return (
    identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    (isGlobalAdmin(identity) ||
      identity.grants.some(
        g =>
          (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project') ||
          (g.role === 'FINANCE_OFFICER' && ['global', 'area', 'branch'].includes(g.scope.kind)),
      ))
  )
}

export function canReadBudgetRecord(
  identity: Identity,
  record: { projectId: string; branchId: string; areaId: string },
): boolean {
  if (!canReadBudgets(identity)) return false
  return (
    isGlobalAdmin(identity) ||
    identity.grants.some(
      g =>
        (g.role === 'PROJECT_MANAGER' && g.scope.kind === 'project' && g.scope.id === record.projectId) ||
        (g.role === 'FINANCE_OFFICER' &&
          (g.scope.kind === 'global' ||
            (g.scope.kind === 'branch' && g.scope.id === record.branchId) ||
            (g.scope.kind === 'area' && g.scope.id === record.areaId))),
    )
  )
}

export interface BudgetValues {
  code: string
  title: string
  projectId: string
  branchId: string
  allocatedMinor: number
  status: BudgetStatus
  fiscalYear: string
  notes: string
}

export interface BudgetHistoryEntry {
  id: string
  action: BudgetHistoryAction
  actorId: string
  actorName: string
  at: string
  reason: string
  before?: BudgetValues
  after?: BudgetValues
}

export interface BudgetRecord extends BudgetValues {
  id: string
  projectName: string
  branchName: string
  areaId: string
  areaName: string
  committedMinor: number
  availableMinor: number
  currency: 'ETB'
  version: number
  updatedAt: string
}

export interface BudgetTotals {
  count: number
  allocatedMinor: number
  committedMinor: number
  availableMinor: number
}

export interface BudgetSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  canWrite: boolean
  totals: BudgetTotals
  projects: { id: string; name: string }[]
  branches: { id: string; name: string }[]
  records: BudgetRecord[]
}

export interface BudgetOptions {
  identity: Identity
  ownerId: string
  generatedAt: string
  projects: { id: string; name: string; code: string }[]
  branches: { id: string; name: string; areaId: string; areaName: string }[]
}

export interface BudgetDetail {
  identity: Identity
  ownerId: string
  generatedAt: string
  canWrite: boolean
  record: BudgetRecord
  history: BudgetHistoryEntry[]
  options?: {
    projects: { id: string; name: string; code: string }[]
    branches: { id: string; name: string; areaId: string; areaName: string }[]
  }
}

export interface BudgetCreateInput {
  code: string
  title: string
  projectId: string
  branchId: string
  allocatedMinor: number
  fiscalYear: string
  notes: string
  reason: string
  idempotencyKey: string
}

export interface BudgetEditInput extends Omit<BudgetCreateInput, 'idempotencyKey'> {
  id: string
  version: number
  status: BudgetStatus
  idempotencyKey: string
}

export type BudgetValidationBlock =
  | 'invalidCode'
  | 'invalidTitle'
  | 'projectRequired'
  | 'branchRequired'
  | 'invalidAmount'
  | 'belowCommitted'
  | 'invalidYear'
  | 'invalidStatus'
  | 'notesTooLong'
  | 'reasonRequired'
  | 'confirmRequired'
  | null

export interface BudgetService {
  load(signal?: AbortSignal): Promise<BudgetSnapshot>
  options(signal?: AbortSignal): Promise<BudgetOptions>
  detail(id: string, signal?: AbortSignal): Promise<BudgetDetail>
  create(
    input: BudgetCreateInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: BudgetRecord; history: BudgetHistoryEntry[]; replayed: boolean }>
  update(
    input: BudgetEditInput,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: BudgetRecord; history: BudgetHistoryEntry[]; replayed: boolean }>
}

const MAX_ETB_MINOR = 99_999_999_999
const CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,23}$/
const YEAR_RE = /^\d{4}$/
const AMOUNT_RE = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/

export function parseEtbMinor(raw: string): number | null {
  const cleaned = raw.trim()
  if (!AMOUNT_RE.test(cleaned)) return null
  const [whole, frac = ''] = cleaned.split('.')
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  if (!Number.isSafeInteger(minor) || minor < 0 || minor > MAX_ETB_MINOR) return null
  return minor
}

export function formatEtbInput(minor: number): string {
  const whole = Math.trunc(minor / 100)
  const frac = Math.abs(minor % 100)
  return `${whole}.${String(frac).padStart(2, '0')}`
}

export function budgetValues(b: BudgetValues): BudgetValues {
  return {
    code: b.code,
    title: b.title,
    projectId: b.projectId,
    branchId: b.branchId,
    allocatedMinor: b.allocatedMinor,
    status: b.status,
    fiscalYear: b.fiscalYear,
    notes: b.notes,
  }
}

export function budgetEditNeedsConfirm(
  prev: Pick<BudgetValues, 'status' | 'allocatedMinor'>,
  next: Pick<BudgetValues, 'status' | 'allocatedMinor'>,
): boolean {
  if (next.allocatedMinor < prev.allocatedMinor) return true
  if (prev.status !== next.status && (next.status === 'FROZEN' || next.status === 'CLOSED' || prev.status === 'CLOSED')) {
    return true
  }
  return false
}

export function budgetCreateBlocked(input: {
  code: string
  title: string
  projectId: string
  branchId: string
  allocatedMinor: number | null
  fiscalYear: string
  notes: string
  reason: string
}): BudgetValidationBlock {
  const code = input.code.trim().toUpperCase()
  if (!CODE_RE.test(code)) return 'invalidCode'
  const title = input.title.trim()
  if (title.length < 3 || title.length > 120) return 'invalidTitle'
  if (!input.projectId.trim()) return 'projectRequired'
  if (!input.branchId.trim()) return 'branchRequired'
  if (input.allocatedMinor === null || !Number.isSafeInteger(input.allocatedMinor) || input.allocatedMinor <= 0 || input.allocatedMinor > MAX_ETB_MINOR) {
    return 'invalidAmount'
  }
  const year = Number(input.fiscalYear.trim())
  if (!YEAR_RE.test(input.fiscalYear.trim()) || year < 2000 || year > 2100) return 'invalidYear'
  if (input.notes.trim().length > 500) return 'notesTooLong'
  if (input.reason.trim().length > 500) return 'reasonRequired'
  return null
}

export function budgetEditBlocked(
  input: {
    code: string
    title: string
    projectId: string
    branchId: string
    allocatedMinor: number | null
    status: BudgetStatus
    fiscalYear: string
    notes: string
    reason: string
  },
  prev: Pick<BudgetRecord, 'status' | 'allocatedMinor' | 'committedMinor'>,
  confirmed: boolean,
): BudgetValidationBlock {
  const base = budgetCreateBlocked(input)
  if (base) return base
  if (!budgetStatuses.includes(input.status)) return 'invalidStatus'
  if (input.allocatedMinor! < prev.committedMinor) return 'belowCommitted'
  const reason = input.reason.trim()
  if (reason.length < 5 || reason.length > 500) return 'reasonRequired'
  if (budgetEditNeedsConfirm(prev, { status: input.status, allocatedMinor: input.allocatedMinor! }) && !confirmed) {
    return 'confirmRequired'
  }
  return null
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= MAX_ETB_MINOR
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validActions = new Set<BudgetHistoryAction>(['CREATE', 'UPDATE', 'FREEZE', 'CLOSE', 'REOPEN'])

export function validateBudgetCreate(input: BudgetCreateInput): BudgetCreateInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: BudgetCreateInput = {
    code: input.code.trim().toUpperCase(),
    title: input.title.trim(),
    projectId: input.projectId.trim(),
    branchId: input.branchId.trim(),
    allocatedMinor: input.allocatedMinor,
    fiscalYear: input.fiscalYear.trim(),
    notes: input.notes.trim(),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (budgetCreateBlocked(n) || !text(n.idempotencyKey) || n.idempotencyKey.length > 100) {
    throw new AreaError('VALIDATION')
  }
  return n
}

export function validateBudgetEdit(input: BudgetEditInput): BudgetEditInput {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const n: BudgetEditInput = {
    id: input.id.trim(),
    version: input.version,
    code: input.code.trim().toUpperCase(),
    title: input.title.trim(),
    projectId: input.projectId.trim(),
    branchId: input.branchId.trim(),
    allocatedMinor: input.allocatedMinor,
    status: input.status,
    fiscalYear: input.fiscalYear.trim(),
    notes: input.notes.trim(),
    reason: input.reason.trim(),
    idempotencyKey: input.idempotencyKey,
  }
  if (
    !text(n.id) ||
    !Number.isSafeInteger(n.version) || n.version < 1 ||
    !budgetStatuses.includes(n.status) ||
    budgetCreateBlocked(n) ||
    n.reason.length < 5 || n.reason.length > 500 ||
    !text(n.idempotencyKey) || n.idempotencyKey.length > 100
  ) {
    throw new AreaError('VALIDATION')
  }
  return n
}

function validRecord(r: BudgetRecord, identity: Identity): boolean {
  return (
    !!r && !hasSecretKey(r) && text(r.id) &&
    text(r.code) && text(r.title) &&
    text(r.projectId) && text(r.projectName) &&
    text(r.branchId) && text(r.branchName) &&
    text(r.areaId) && text(r.areaName) &&
    canReadBudgetRecord(identity, r) &&
    money(r.allocatedMinor) &&
    money(r.committedMinor) &&
    money(r.availableMinor) &&
    r.currency === 'ETB' &&
    budgetStatuses.includes(r.status) &&
    text(r.fiscalYear) &&
    typeof r.notes === 'string' &&
    Number.isSafeInteger(r.version) && r.version >= 1 &&
    instant(r.updatedAt)
  )
}

function validHistory(entries: unknown): entries is BudgetHistoryEntry[] {
  return (
    Array.isArray(entries) &&
    entries.every(
      h =>
        h && !hasSecretKey(h) &&
        text(h.id) &&
        validActions.has(h.action) &&
        text(h.actorId) &&
        text(h.actorName) &&
        instant(h.at) &&
        typeof h.reason === 'string',
    )
  )
}

function validOptionLists(o: {
  projects?: { id: string; name: string; code: string }[]
  branches?: { id: string; name: string; areaId: string; areaName: string }[]
}): boolean {
  return (
    Array.isArray(o.projects) &&
    o.projects.every(p => p && !hasSecretKey(p) && text(p.id) && text(p.name) && text(p.code)) &&
    Array.isArray(o.branches) &&
    o.branches.every(b => b && !hasSecretKey(b) && text(b.id) && text(b.name) && text(b.areaId) && text(b.areaName))
  )
}

export function mapBudgets(value: unknown, identity: Identity): BudgetSnapshot {
  const d = value as BudgetSnapshot
  if (!canReadBudgets(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) ||
    d.canWrite !== canWriteBudgets(identity) ||
    !d.totals ||
    !Number.isSafeInteger(d.totals.count) || d.totals.count < 0 ||
    !money(d.totals.allocatedMinor) ||
    !money(d.totals.committedMinor) ||
    !money(d.totals.availableMinor) ||
    !Array.isArray(d.projects) ||
    !Array.isArray(d.branches) ||
    !Array.isArray(d.records)
  ) return fail()

  if (d.totals.count !== d.records.length) return fail()

  const seen = new Set<string>()
  for (const r of d.records) {
    if (!validRecord(r, identity) || seen.has(r.id)) return fail()
    seen.add(r.id)
  }

  for (const p of d.projects) if (!p || !text(p.id) || !text(p.name)) return fail()
  for (const b of d.branches) if (!b || !text(b.id) || !text(b.name)) return fail()

  return { ...d, identity }
}

export function mapBudgetOptions(value: unknown, identity: Identity): BudgetOptions {
  const d = value as BudgetOptions
  if (!canWriteBudgets(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || !instant(d.generatedAt) || !validOptionLists(d)) {
    return fail()
  }
  return { ...d, identity }
}

export function mapBudgetDetail(value: unknown, identity: Identity, id: string): BudgetDetail {
  const d = value as BudgetDetail
  if (!canReadBudgets(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id ||
    !instant(d.generatedAt) ||
    d.canWrite !== canWriteBudgets(identity) ||
    !d.record || d.record.id !== id ||
    !validRecord(d.record, identity) ||
    !validHistory(d.history) ||
    (d.options !== undefined && !validOptionLists(d.options))
  ) return fail()
  return { ...d, identity }
}

export function mapBudgetSaved(
  value: unknown,
  identity: Identity,
  expected: { id?: string; version?: number; code: string; status?: BudgetStatus },
) {
  const d = value as { record: BudgetRecord; history: BudgetHistoryEntry[]; replayed: boolean }
  if (!canWriteBudgets(identity)) return fail()
  if (
    !d || hasSecretKey(d) || typeof d.replayed !== 'boolean' ||
    !d.record || !validRecord(d.record, identity) ||
    !validHistory(d.history) ||
    d.record.code !== expected.code ||
    (expected.id !== undefined && d.record.id !== expected.id) ||
    (expected.version !== undefined && d.record.version !== expected.version + 1) ||
    (expected.status !== undefined && d.record.status !== expected.status)
  ) return fail()
  return { identity, record: d.record, history: d.history, replayed: d.replayed }
}
