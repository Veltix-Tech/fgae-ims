import type { Identity } from './auth'
import { AreaError } from './areas'

export const notificationCategories = [
  'APPLICATION',
  'ASSIGNMENT',
  'ATTENDANCE',
  'FINANCE',
  'PAYMENT',
] as const
export type NotificationCategory = typeof notificationCategories[number]

export const notificationKinds = [
  'APP_DECISION',
  'APP_CORRECTION',
  'MEMBERSHIP_REVIEW',
  'MEMBERSHIP_UPDATE',
  'ASSIGNMENT_ACTIVE',
  'ATTENDANCE_PENDING',
  'ATTENDANCE_DECISION',
  'ALLOWANCE_UPDATE',
  'PAYOUT_UPDATE',
  'PAYMENT_PENDING',
  'PAYMENT_CONFIRMED',
  'PAYMENT_STOPPED',
] as const
export type NotificationKind = typeof notificationKinds[number]

export function canReadNotifications(identity: Identity): boolean {
  return !identity.mustChangePassword && (identity.accountState === 'ACTIVE' || identity.accountState === 'PENDING')
}

export interface NotificationItem {
  id: string
  category: NotificationCategory
  kind: NotificationKind
  params: {
    title: string
    status?: string
    reference?: string
    amountMinor?: number
  }
  createdAt: string
  read: boolean
  href: string | null
}

export interface NotificationSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  unreadCount: number
  items: NotificationItem[]
}

export interface NotificationService {
  load(signal?: AbortSignal): Promise<NotificationSnapshot>
  markRead(id: string, signal?: AbortSignal): Promise<{ identity: Identity; unreadCount: number; readIds: string[] }>
  markAllRead(signal?: AbortSignal): Promise<{ identity: Identity; unreadCount: number; readIds: string[] }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validCategories = new Set<NotificationCategory>(notificationCategories)
const validKinds = new Set<NotificationKind>(notificationKinds)

export function mapNotifications(value: unknown, identity: Identity): NotificationSnapshot {
  const d = value as NotificationSnapshot
  if (!canReadNotifications(identity)) return fail()
  if (
    !d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true ||
    !instant(d.generatedAt) ||
    !Number.isSafeInteger(d.unreadCount) || d.unreadCount < 0 ||
    !Array.isArray(d.items)
  ) return fail()
  const seen = new Set<string>()
  for (const item of d.items) {
    if (
      !item || hasSecretKey(item) || !text(item.id) || seen.has(item.id) ||
      !validCategories.has(item.category) || !validKinds.has(item.kind) ||
      !item.params || !text(item.params.title) || !instant(item.createdAt) ||
      typeof item.read !== 'boolean' ||
      !(item.href === null || (typeof item.href === 'string' && item.href.startsWith('/') && !item.href.startsWith('//')))
    ) return fail()
    seen.add(item.id)
  }
  return { ...d, identity }
}

export function mapNotificationRead(value: unknown, identity: Identity) {
  const d = value as { unreadCount: number; readIds: string[] }
  if (!canReadNotifications(identity)) return fail()
  if (!d || hasSecretKey(d) || !Number.isSafeInteger(d.unreadCount) || d.unreadCount < 0 || !Array.isArray(d.readIds) || !d.readIds.every(text)) {
    return fail()
  }
  return { identity, unreadCount: d.unreadCount, readIds: d.readIds }
}
