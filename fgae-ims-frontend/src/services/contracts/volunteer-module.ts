import type { Identity } from './auth'

export type VolunteerApplicationStatus = 'AWAITING_PAYMENT' | 'REGISTERED' | 'CANCELLED'

export interface VolunteerOption { id: string; name: string; code?: string; description?: string | null; status?: string }
export interface VolunteerApplicationInput {
  firstName: string
  lastName: string
  grandFatherName?: string
  gender: 'MALE' | 'FEMALE'
  email: string
  phone: string
  dateOfBirth: string
  departmentId: string
  projectId?: string
  preferredBranchId: string
  availability?: Record<string, unknown>
  skillIds: string[]
  interestIds: string[]
}
export interface VolunteerApplicationResult { application: Record<string, unknown>; paymentAccess: { token: string; expiresAt: string } }
export type VolunteerPaymentStatus = 'PENDING' | 'PROCESSING' | 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'UNKNOWN'
export function canReadVolunteerPaymentHistory(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' &&
    !identity.mustChangePassword &&
    identity.grants.some(grant => grant.role === 'VOLUNTEER' && grant.scope.kind === 'self')
}
export interface VolunteerPayment {
  id: string
  applicationId: string
  amount: string | number
  currency: string
  status: VolunteerPaymentStatus
  paymentReference: string
  merchantOrderId?: string
  providerOrderReference?: string | null
  checkoutUrl?: string | null
  transactionReference?: string | null
  createdAt?: string | null
  initiatedAt?: string | null
  expiresAt?: string | null
  verifiedAt?: string | null
  failureReason?: string | null
}
export interface VolunteerApplicationPage { applications: Record<string, unknown>[]; pagination: { page: number; limit: number; total: number; totalPages: number; hasNextPage: boolean; hasPreviousPage: boolean } }
export interface VolunteerProfilePage { profiles: Record<string, unknown>[]; page: number; limit: number; total: number; totalPages: number }

export interface VolunteerPaymentHistoryItem {
  id: string
  applicationId: string
  amount: number
  currency: string
  status: VolunteerPaymentStatus
  paymentReference: string
  providerOrderReference?: string | null
  transactionReference?: string | null
  initiatedAt: string | null
  expiresAt: string | null
  verifiedAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface VolunteerPaymentHistoryPage {
  items: VolunteerPaymentHistoryItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export function mapVolunteerPaymentHistory(value: unknown): VolunteerPaymentHistoryPage {
  const page = value as VolunteerPaymentHistoryPage
  const secretKeys = ['token', 'accessToken', 'tokenHash', 'hashedToken', 'privateKey', 'appSecret', 'signature', 'callback']
  if (!page || typeof page !== 'object' || !Array.isArray(page.items) || !page.pagination) throw new Error('INVALID_RESPONSE')
  const secretInValue = (input: unknown): boolean =>
    !!input && typeof input === 'object' &&
    Object.keys(input as Record<string, unknown>).some(key => secretKeys.some(secret => key.toLowerCase().includes(secret.toLowerCase())))
  if (secretInValue(page)) throw new Error('INVALID_RESPONSE')
  for (const item of page.items) {
    if (secretInValue(item) ||
      typeof item.id !== 'string' ||
      typeof item.applicationId !== 'string' ||
      typeof item.amount !== 'number' ||
      typeof item.currency !== 'string' ||
      !['PENDING', 'PROCESSING', 'VERIFIED', 'FAILED', 'EXPIRED', 'UNKNOWN'].includes(item.status) ||
      typeof item.paymentReference !== 'string') {
      throw new Error('INVALID_RESPONSE')
    }
  }
  const pagination = page.pagination
  if (!Number.isInteger(pagination.page) || pagination.page < 1 ||
    !Number.isInteger(pagination.limit) || pagination.limit < 1 ||
    !Number.isInteger(pagination.total) || pagination.total < 0 ||
    !Number.isInteger(pagination.totalPages) || pagination.totalPages < 0) {
    throw new Error('INVALID_RESPONSE')
  }
  return page
}
