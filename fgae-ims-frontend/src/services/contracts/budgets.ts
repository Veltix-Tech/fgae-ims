import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const budgetStatuses = ['ACTIVE', 'FROZEN', 'CLOSED'] as const
export type BudgetStatus = typeof budgetStatuses[number]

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

export interface BudgetRecord {
  id: string
  code: string
  title: string
  projectId: string
  projectName: string
  branchId: string
  branchName: string
  areaId: string
  areaName: string
  allocatedMinor: number
  committedMinor: number
  availableMinor: number
  currency: 'ETB'
  status: BudgetStatus
  fiscalYear: string
  notes: string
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

export interface BudgetService {
  load(signal?: AbortSignal): Promise<BudgetSnapshot>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const money = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }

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
    if (
      !r || hasSecretKey(r) || !text(r.id) || seen.has(r.id) ||
      !text(r.code) || !text(r.title) ||
      !text(r.projectId) || !text(r.projectName) ||
      !text(r.branchId) || !text(r.branchName) ||
      !text(r.areaId) || !text(r.areaName) ||
      !canReadBudgetRecord(identity, r) ||
      !money(r.allocatedMinor) ||
      !money(r.committedMinor) ||
      !money(r.availableMinor) ||
      r.currency !== 'ETB' ||
      !budgetStatuses.includes(r.status) ||
      !text(r.fiscalYear) ||
      typeof r.notes !== 'string' ||
      !Number.isSafeInteger(r.version) || r.version < 1 ||
      !instant(r.updatedAt)
    ) return fail()
    seen.add(r.id)
  }

  for (const p of d.projects) if (!p || !text(p.id) || !text(p.name)) return fail()
  for (const b of d.branches) if (!b || !text(b.id) || !text(b.name)) return fail()

  return { ...d, identity }
}
