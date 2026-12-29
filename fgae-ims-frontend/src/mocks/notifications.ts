import { authService } from './auth'
import { readApplication } from './application'
import { accounts } from './identities'
import { readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationActivities,
  organizationAllowances,
  organizationAssignments,
  organizationAttendance,
  organizationBranches,
  organizationMemberships,
  organizationPayments,
  organizationProjects,
  readOrganization,
  writeOrganization,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import { canReview, canReviewBranch } from '../services/contracts/review'
import { canReadMembershipReviews, canReviewMembershipBranch } from '../services/contracts/membership-reviews'
import { canReadAssignments, canReadAssignmentRecord } from '../services/contracts/assignments'
import { canReadAttendance, canReadAttendanceRecord } from '../services/contracts/attendance'
import { canReadAllowances, canReadAllowanceRecord } from '../services/contracts/allowances'
import { canReadPayouts, canReadPayoutRecord } from '../services/contracts/payouts'
import { canReadPayments, canReadPaymentRecord } from '../services/contracts/payments'
import type { Identity } from '../services/contracts/auth'
import {
  canReadNotifications,
  mapNotificationRead,
  mapNotifications,
  type NotificationItem,
  type NotificationService,
} from '../services/contracts/notifications'

function deriveItems(identity: Identity): NotificationItem[] {
  const store = readOrganization()
  const readSet = new Set(store.notificationsRead?.[identity.id] ?? [])
  const branches = organizationBranches(store)
  const branchMap = new Map(branches.map(b => [b.id, b]))
  const projects = organizationProjects(store)
  const projectMap = new Map(projects.map(p => [p.id, p]))
  const activities = organizationActivities(store)
  const activityMap = new Map(activities.map(a => [a.id, a]))
  const assignments = organizationAssignments(store)
  const assignmentMap = new Map(assignments.map(a => [a.id, a]))

  const items: Omit<NotificationItem, 'read'>[] = []

  // Own volunteer application notices (for applicants/volunteers)
  const ownApp = readApplication(identity)
  if (ownApp) {
    items.push({
      id: `notice:own-app:${ownApp.id}:${ownApp.status}`,
      category: 'APPLICATION',
      kind: ownApp.status === 'RETURNED' ? 'APP_CORRECTION' : 'APP_DECISION',
      params: { title: ownApp.fields.fullName, status: ownApp.status },
      createdAt: ownApp.updatedAt,
      href: ownApp.status === 'RETURNED' ? '/my-application/edit' : '/my-application',
    })
  }

  // Pending volunteer applications awaiting review
  if (canReview(identity)) {
    const people = new Map([...accounts, ...readRegisteredIdentities()].map(i => [i.id, i]))
    for (const person of people.values()) {
      const app = readApplication(person)
      if (!app || app.status !== 'PENDING') continue
      const branch = branchMap.get(app.fields.branchId)
      if (!branch || !canReviewBranch(identity, branch)) continue
      items.push({
        id: `notice:review-app:${app.id}:${app.status}`,
        category: 'APPLICATION',
        kind: 'APP_DECISION',
        params: { title: app.fields.fullName, status: app.status },
        createdAt: app.updatedAt,
        href: `/applications/${encodeURIComponent(app.id)}`,
      })
    }
  }

  // Membership notices (reviewers & owners)
  for (const m of organizationMemberships(store)) {
    if (m.ownerId === identity.id) {
      items.push({
        id: `notice:own-mem:${m.id}:${m.version}`,
        category: 'APPLICATION',
        kind: 'MEMBERSHIP_UPDATE',
        params: { title: m.category ?? m.ownerName, status: m.review ?? m.status },
        createdAt: m.updatedAt,
        href: `/membership/applications/${encodeURIComponent(m.id)}`,
      })
    } else if (m.review === 'PENDING' && canReadMembershipReviews(identity)) {
      const branch = m.branchId ? branchMap.get(m.branchId) : null
      if (branch && canReviewMembershipBranch(identity, branch)) {
        items.push({
          id: `notice:rev-mem:${m.id}:${m.version}`,
          category: 'APPLICATION',
          kind: 'MEMBERSHIP_REVIEW',
          params: { title: m.ownerName, status: m.review },
          createdAt: m.updatedAt,
          href: `/membership-reviews/${encodeURIComponent(m.id)}`,
        })
      }
    }
  }

  // Assignment notices
  if (canReadAssignments(identity)) {
    for (const a of assignments) {
      const act = activityMap.get(a.activityId)
      const proj = act?.projectId ? projectMap.get(act.projectId) : null
      if (!canReadAssignmentRecord(identity, {
        volunteerId: a.volunteerId,
        supervisorId: a.supervisorId,
        historicalSupervisorIds: a.historicalSupervisorIds,
        areaId: a.areaId,
        branchId: a.branchId,
        projectId: proj?.id ?? null,
      })) continue
      if (a.state !== 'ACTIVE') continue
      items.push({
        id: `notice:assign:${a.id}:${a.version}`,
        category: 'ASSIGNMENT',
        kind: 'ASSIGNMENT_ACTIVE',
        params: { title: act?.title ?? a.id, status: a.state },
        createdAt: a.updatedAt,
        href: `/assignments/${encodeURIComponent(a.id)}`,
      })
    }
  }

  // Attendance notices
  if (canReadAttendance(identity)) {
    for (const att of organizationAttendance(store)) {
      const a = assignmentMap.get(att.assignmentId)
      if (!a) continue
      const act = activityMap.get(a.activityId)
      if (!canReadAttendanceRecord(identity, {
        volunteerId: a.volunteerId,
        assignmentSupervisorId: att.assignedSupervisorId,
        reviewedById: att.reviewedById,
        historicalSupervisorIds: a.historicalSupervisorIds,
        areaId: a.areaId,
        branchId: a.branchId,
        projectId: act?.projectId ?? null,
      })) continue
      items.push({
        id: `notice:att:${att.id}:${att.verification}`,
        category: 'ATTENDANCE',
        kind: att.verification === 'PENDING' ? 'ATTENDANCE_PENDING' : 'ATTENDANCE_DECISION',
        params: { title: act?.title ?? att.id, status: att.verification },
        createdAt: att.updatedAt,
        href: `/attendance/${encodeURIComponent(att.id)}`,
      })
    }
  }

  // Allowance & payout notices
  for (const al of organizationAllowances(store)) {
    if (['APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(al.state) && canReadPayouts(identity) && canReadPayoutRecord(identity, al)) {
      items.push({
        id: `notice:payout:${al.id}:${al.state}:${al.version}`,
        category: 'FINANCE',
        kind: 'PAYOUT_UPDATE',
        params: { title: al.title, status: al.state, amountMinor: al.amountMinor },
        createdAt: al.updatedAt,
        href: `/payouts/${encodeURIComponent(al.id)}`,
      })
    } else if (canReadAllowances(identity) && canReadAllowanceRecord(identity, al)) {
      items.push({
        id: `notice:allow:${al.id}:${al.state}:${al.version}`,
        category: 'FINANCE',
        kind: 'ALLOWANCE_UPDATE',
        params: { title: al.title, status: al.state },
        createdAt: al.updatedAt,
        href: `/allowances/${encodeURIComponent(al.id)}`,
      })
    }
  }

  // Payment notices
  if (canReadPayments(identity)) {
    for (const p of organizationPayments(store)) {
      if (!canReadPaymentRecord(identity, p)) continue
      items.push({
        id: `notice:pay:${p.id}:${p.state}:${p.version}`,
        category: 'PAYMENT',
        kind: p.state === 'PENDING' ? 'PAYMENT_PENDING' : p.state === 'SUCCESSFUL' ? 'PAYMENT_CONFIRMED' : 'PAYMENT_STOPPED',
        params: {
          title: p.title,
          status: p.state,
          reference: p.receiptNumber ?? p.providerRef ?? undefined,
          amountMinor: p.amountMinor,
        },
        createdAt: p.updatedAt,
        href: `/payments/${encodeURIComponent(p.id)}`,
      })
    }
  }

  return items
    .map(item => ({ ...item, read: readSet.has(item.id) }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadNotifications(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const notificationService: NotificationService = {
  async load(signal) {
    const identity = await guard(signal)
    const items = deriveItems(identity)
    return mapNotifications(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        unreadCount: items.filter(i => !i.read).length,
        items,
      },
      identity,
    )
  },

  async markRead(id, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const items = deriveItems(identity)
      const target = items.find(i => i.id === id)
      if (!target) throw new AreaError('NOT_FOUND')
      const store = readOrganization()
      const current = new Set(store.notificationsRead?.[identity.id] ?? [])
      current.add(id)
      const readIds = [...current]
      writeOrganization({
        ...store,
        notificationsRead: { ...store.notificationsRead, [identity.id]: readIds },
      })
      const unreadCount = items.filter(i => !current.has(i.id)).length
      return mapNotificationRead({ unreadCount, readIds }, identity)
    })
  },

  async markAllRead(signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const items = deriveItems(identity)
      const store = readOrganization()
      const current = new Set(store.notificationsRead?.[identity.id] ?? [])
      for (const i of items) current.add(i.id)
      const readIds = [...current]
      writeOrganization({
        ...store,
        notificationsRead: { ...store.notificationsRead, [identity.id]: readIds },
      })
      return mapNotificationRead({ unreadCount: 0, readIds }, identity)
    })
  },
}
