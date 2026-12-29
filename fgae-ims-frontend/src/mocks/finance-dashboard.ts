import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAllowances,
  organizationBranches,
  organizationBudgets,
  organizationPayments,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredAllowance,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import { isGlobalAdmin } from '../services/contracts/participant-overview'
import {
  buildAllowanceDashboard,
  buildPaymentDashboard,
  canReadFinanceDashboard,
  canReviewFinanceQueue,
  isRecordInFinanceScope,
  mapAllowanceStatusForDashboard,
  mapPaymentStatusForDashboard,
  validateFinanceRejectReason,
  type DevAllowanceStatus,
  type FinanceDashboardService,
  type FinanceQueueItem,
} from '../services/contracts/finance-dashboard'

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  m.set('fictional-finance-reviewer', 'Demo Finance Reviewer')
  m.set('fictional-outside-volunteer', 'Outside Volunteer')
  m.set('fictional-outside-supervisor', 'Outside Supervisor')
  return m
}

async function guardRead(signal?: AbortSignal): Promise<Identity> {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadFinanceDashboard(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardReview(signal?: AbortSignal): Promise<Identity> {
  const identity = await guardRead(signal)
  if (!canReviewFinanceQueue(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

function mapStoredAllowanceStatus(row: StoredAllowance): DevAllowanceStatus {
  if (row.state === 'RETURNED' || row.state === 'CANCELLED' || row.state === 'FAILED') {
    const last = row.history?.[row.history.length - 1]
    if (last && !row.verifiedBy) return 'SUPERVISOR_REJECTED'
    if (row.state === 'RETURNED' && !row.verifiedBy) return 'SUPERVISOR_REJECTED'
    return 'FINANCE_REJECTED'
  }
  return mapAllowanceStatusForDashboard(row.state)
}

function financeApproveCap(identity: Identity): boolean {
  return isGlobalAdmin(identity) || identity.id === 'fictional-person-6'
}

export const financeDashboardService: FinanceDashboardService = {
  async load(signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const names = userMap()
    const projectMap = new Map(organizationProjects(store).map(p => [p.id, p.name]))
    const branchMap = new Map(organizationBranches(store).map(b => [b.id, b.name]))

    const scopedAllowances = organizationAllowances(store)
      .filter(a => a.state !== 'DRAFT')
      .filter(a => isRecordInFinanceScope(identity, a))

    const scopedPayments = organizationPayments(store)
      .filter(p => isRecordInFinanceScope(identity, p))

    const canReview = canReviewFinanceQueue(identity)
    const admin = isGlobalAdmin(identity)

    const queue: FinanceQueueItem[] = canReview
      ? scopedAllowances
          .filter(a => a.state === 'VERIFIED')
          .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
          .map(a => {
            const selfRequestBlocked = !admin && a.createdBy === identity.id
            const hasCap = financeApproveCap(identity)
            return {
              id: a.id,
              title: a.title,
              volunteerName: names.get(a.volunteerId) ?? a.volunteerId,
              projectName: projectMap.get(a.projectId) ?? a.projectId,
              branchName: branchMap.get(a.branchId) ?? a.branchId,
              amount: a.amountMinor / 100,
              currency: 'ETB',
              reason: a.notes,
              status: 'FORWARDED_TO_FINANCE',
              submittedAt: a.updatedAt,
              version: a.version,
              canApprove: hasCap && !selfRequestBlocked,
              canReject: hasCap,
              selfRequestBlocked,
              href: `/allowances/${encodeURIComponent(a.id)}`,
            }
          })
      : []

    return {
      identity,
      ownerId: identity.id,
      complete: true,
      generatedAt: new Date().toISOString(),
      timezone: 'Africa/Addis_Ababa',
      canReviewQueue: canReview,
      allowanceDashboard: buildAllowanceDashboard(
        scopedAllowances.map(a => ({
          currency: 'ETB',
          amount: a.amountMinor / 100,
          status: mapStoredAllowanceStatus(a),
        })),
      ),
      paymentDashboard: buildPaymentDashboard(
        scopedPayments.map(p => ({
          currency: 'ETB',
          amount: p.amountMinor / 100,
          status: mapPaymentStatusForDashboard(p.state),
        })),
      ),
      queue,
    }
  },

  async approve(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardReview(signal)
      if (!input.id || !input.idempotencyKey) throw new AreaError('VALIDATION')
      const store = readOrganization()
      const payload = JSON.stringify({ kind: 'fin-dash-approve', id: input.id })
      const receipt = store.allowanceReceipts?.[input.idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        const saved = receipt.result as { id: string; version: number }
        return { id: saved.id, status: 'FINANCE_APPROVED', version: saved.version, replayed: true }
      }

      const list = organizationAllowances(store)
      const target = list.find(a => a.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!isRecordInFinanceScope(identity, target)) throw new AreaError('FORBIDDEN')
      if (input.version !== undefined && target.version !== input.version) throw new AreaError('CONFLICT')
      if (target.state !== 'VERIFIED') throw new AreaError('CONFLICT')

      const admin = isGlobalAdmin(identity)
      if (!admin && (!financeApproveCap(identity) || target.createdBy === identity.id)) {
        throw new AreaError('FORBIDDEN')
      }

      let budgets = organizationBudgets(store)
      if (target.budgetId) {
        const budget = budgets.find(b => b.id === target.budgetId)
        if (!budget || budget.status !== 'ACTIVE' || budget.availableMinor < target.amountMinor) {
          throw new AreaError('IMPACT_BLOCKED')
        }
        budgets = budgets.map(b =>
          b.id === budget.id
            ? {
                ...b,
                committedMinor: b.committedMinor + target.amountMinor,
                availableMinor: b.availableMinor - target.amountMinor,
                version: b.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : b,
        )
      }

      const at = new Date().toISOString()
      const names = userMap()
      const nextVersion = target.version + 1
      const entry = {
        id: `allow-hist-${crypto.randomUUID()}`,
        action: 'APPROVE' as const,
        actorId: identity.id,
        actorName: names.get(identity.id) ?? identity.name,
        at,
        state: 'APPROVED' as const,
        reason: 'Approved from finance allowance queue.',
        overrideByAdmin: admin && target.createdBy === identity.id,
      }
      const updated: StoredAllowance = {
        ...target,
        state: 'APPROVED',
        approvedBy: identity.id,
        version: nextVersion,
        updatedAt: at,
        history: [...(target.history ?? []), entry],
      }

      writeOrganization({
        ...store,
        budgets,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
        allowanceReceipts: {
          ...store.allowanceReceipts,
          [input.idempotencyKey]: {
            actor: identity.id,
            payload,
            id: updated.id,
            result: { id: updated.id, version: nextVersion },
          },
        },
      })
      return { id: updated.id, status: 'FINANCE_APPROVED', version: nextVersion, replayed: false }
    })
  },

  async reject(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardReview(signal)
      const reasonErr = validateFinanceRejectReason(input.reason)
      if (!input.id || !input.idempotencyKey || reasonErr) throw new AreaError('VALIDATION')
      const reason = input.reason.trim()

      const store = readOrganization()
      const payload = JSON.stringify({ kind: 'fin-dash-reject', id: input.id, reason })
      const receipt = store.allowanceReceipts?.[input.idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        const saved = receipt.result as { id: string; version: number }
        return { id: saved.id, status: 'FINANCE_REJECTED', version: saved.version, replayed: true }
      }

      const list = organizationAllowances(store)
      const target = list.find(a => a.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!isRecordInFinanceScope(identity, target)) throw new AreaError('FORBIDDEN')
      if (input.version !== undefined && target.version !== input.version) throw new AreaError('CONFLICT')
      if (target.state !== 'VERIFIED') throw new AreaError('CONFLICT')
      if (!isGlobalAdmin(identity) && !financeApproveCap(identity)) throw new AreaError('FORBIDDEN')

      const at = new Date().toISOString()
      const names = userMap()
      const nextVersion = target.version + 1
      const entry = {
        id: `allow-hist-${crypto.randomUUID()}`,
        action: 'RETURN' as const,
        actorId: identity.id,
        actorName: names.get(identity.id) ?? identity.name,
        at,
        state: 'RETURNED' as const,
        reason,
        overrideByAdmin: false,
      }
      const updated: StoredAllowance = {
        ...target,
        state: 'RETURNED',
        version: nextVersion,
        updatedAt: at,
        history: [...(target.history ?? []), entry],
      }

      writeOrganization({
        ...store,
        allowances: list.map(a => (a.id === updated.id ? updated : a)),
        allowanceReceipts: {
          ...store.allowanceReceipts,
          [input.idempotencyKey]: {
            actor: identity.id,
            payload,
            id: updated.id,
            result: { id: updated.id, version: nextVersion },
          },
        },
      })
      return { id: updated.id, status: 'FINANCE_REJECTED', version: nextVersion, replayed: false }
    })
  },
}
