import { authService } from './auth'
import {
  organizationActivities,
  organizationAllowances,
  organizationAssignments,
  organizationAttendance,
  organizationBudgets,
  organizationMemberships,
  organizationPayments,
  organizationPersonnel,
  readOrganization,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  auditQueryString,
  canReadAudit,
  mapAudit,
  normalizeAuditFilters,
  type AuditEntry,
  type AuditService,
} from '../services/contracts/audit'

export { auditQueryString }

export const auditService: AuditService = {
  async load(rawFilters, signal) {
    signal?.throwIfAborted()
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadAudit(identity)) throw new AreaError('FORBIDDEN')
    signal?.throwIfAborted()

    const filters = normalizeAuditFilters(rawFilters)
    const store = readOrganization()
    const entries: AuditEntry[] = []

    for (const act of organizationActivities(store)) {
      for (const h of act.history) {
        entries.push({
          id: `act:${act.id}:${h.id}`,
          module: 'ACTIVITIES',
          recordId: act.id,
          recordTitle: act.title,
          action: h.action,
          actorName: h.actor,
          at: h.at,
          reason: h.reason ?? null,
          href: `/activities/${encodeURIComponent(act.id)}`,
        })
      }
    }

    for (const a of organizationAssignments(store)) {
      for (const h of a.history) {
        entries.push({
          id: `assign:${a.id}:${h.id}`,
          module: 'ASSIGNMENTS',
          recordId: a.id,
          recordTitle: a.id,
          action: h.action,
          actorName: h.actor,
          at: h.at,
          reason: h.reason ?? null,
          href: `/assignments/${encodeURIComponent(a.id)}`,
        })
      }
    }

    for (const att of organizationAttendance(store)) {
      for (const h of att.history) {
        entries.push({
          id: `att:${att.id}:${h.id}`,
          module: 'ATTENDANCE',
          recordId: att.id,
          recordTitle: `Attendance ${att.date}`,
          action: h.action,
          actorName: h.actor,
          at: h.at,
          reason: h.reason ?? null,
          href: `/attendance/${encodeURIComponent(att.id)}`,
        })
      }
    }

    for (const p of organizationPersonnel(store)) {
      for (const h of p.history) {
        entries.push({
          id: `pers:${p.id}:${h.id}`,
          module: 'PERSONNEL',
          recordId: p.id,
          recordTitle: p.name,
          action: h.action,
          actorName: h.actor,
          at: h.at,
          reason: h.reason ?? null,
          href: `/personnel/${encodeURIComponent(p.id)}`,
        })
      }
    }

    for (const m of organizationMemberships(store)) {
      for (const h of m.history) {
        entries.push({
          id: `mem:${m.id}:${h.id}`,
          module: 'MEMBERSHIPS',
          recordId: m.id,
          recordTitle: m.ownerName,
          action: h.kind ? `${h.kind}_${h.status}` : h.status,
          actorName: h.actorName,
          at: h.at,
          reason: h.note ?? null,
          href: `/membership-reviews/${encodeURIComponent(m.id)}`,
        })
      }
    }

    for (const b of organizationBudgets(store)) {
      for (const h of b.history ?? []) {
        entries.push({
          id: `bud:${b.id}:${h.id}`,
          module: 'BUDGETS',
          recordId: b.id,
          recordTitle: b.title,
          action: h.action,
          actorName: h.actorName,
          at: h.at,
          reason: h.reason ?? null,
          href: `/budgets/${encodeURIComponent(b.id)}`,
        })
      }
    }

    for (const al of organizationAllowances(store)) {
      for (const h of al.history ?? []) {
        entries.push({
          id: `allow:${al.id}:${h.id}`,
          module: 'ALLOWANCES',
          recordId: al.id,
          recordTitle: al.title,
          action: h.action,
          actorName: h.actorName,
          at: h.at,
          reason: h.reason ?? null,
          href: `/allowances/${encodeURIComponent(al.id)}`,
        })
      }
      for (const att of al.payoutAttempts ?? []) {
        entries.push({
          id: `payatt:${al.id}:${att.id}`,
          module: 'PAYOUTS',
          recordId: al.id,
          recordTitle: al.title,
          action: att.status,
          actorName: att.actorName,
          at: att.at,
          reason: att.reason ?? `${att.channel} · ${att.reference}`,
          href: `/payouts/${encodeURIComponent(al.id)}`,
        })
      }
    }

    for (const pay of organizationPayments(store)) {
      entries.push({
        id: `pay:${pay.id}:v${pay.version}`,
        module: 'PAYMENTS',
        recordId: pay.id,
        recordTitle: pay.title,
        action: pay.state,
        actorName: pay.payerId,
        at: pay.updatedAt,
        reason: pay.receiptNumber ? `Receipt ${pay.receiptNumber}` : pay.providerRef ? `Ref ${pay.providerRef}` : null,
        href: `/payments/${encodeURIComponent(pay.id)}`,
      })
    }

    for (const sh of store.settingsHistory ?? []) {
      entries.push({
        id: `settings:${sh.id}`,
        module: 'SETTINGS',
        recordId: 'policy-settings',
        recordTitle: 'Organization policy settings',
        action: sh.action,
        actorName: sh.actorName,
        at: sh.at,
        reason: `${sh.reason} (${sh.summary})`,
        href: '/settings',
      })
    }

    const q = filters.q.toLocaleLowerCase()
    const filtered = entries
      .filter(e => {
        if (filters.module && e.module !== filters.module) return false
        const day = e.at.slice(0, 10)
        if (filters.from && day < filters.from) return false
        if (filters.to && day > filters.to) return false
        if (!q) return true
        return `${e.module} ${e.action} ${e.recordTitle} ${e.actorName} ${e.reason ?? ''} ${e.recordId}`
          .toLocaleLowerCase()
          .includes(q)
      })
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))

    return mapAudit(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        timezone: 'Africa/Addis_Ababa',
        filters,
        entries: filtered,
      },
      identity,
    )
  },
}
