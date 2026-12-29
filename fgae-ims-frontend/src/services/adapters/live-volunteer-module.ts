import { authService, client } from './live-auth'
import { mapVolunteerPaymentHistory, type VolunteerApplicationInput, type VolunteerApplicationPage, type VolunteerApplicationResult, type VolunteerOption, type VolunteerPayment, type VolunteerPaymentHistoryPage, type VolunteerProfilePage } from '../contracts/volunteer-module'

const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
async function publicRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', credentials: 'include', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const result = await response.json().catch(() => null) as { success?: boolean; data?: T; paymentAccess?: VolunteerApplicationResult['paymentAccess']; message?: string } | null
  if (!response.ok || result?.success !== true) throw new Error(result?.message || `Request failed (${response.status})`)
  return (result && 'paymentAccess' in result ? { application: result.data, paymentAccess: result.paymentAccess } : result?.data) as T
}

export const volunteerModuleService = {
  branches: () => publicRequest<{ id: string; name: string }[]>('/branches/options'),
  departments: () => publicRequest<VolunteerOption[]>('/api/volunteers/departments'),
  projects: () => publicRequest<VolunteerOption[]>('/api/volunteers/projects/options'),
  submit: (input: VolunteerApplicationInput) => publicRequest<VolunteerApplicationResult>('/api/volunteers/applications', input),
  async staffSubmit(input: VolunteerApplicationInput) {
    const identity = await authService.restore(); if (!identity) throw new Error('SESSION_EXPIRED')
    return client.staffApplicationRequest(input) as Promise<VolunteerApplicationResult>
  },
  async applications(params: { page?: number; limit?: number; status?: string; search?: string } = {}) {
    const identity = await authService.restore(); if (!identity) throw new Error('SESSION_EXPIRED')
    const query = new URLSearchParams(); for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value))
    return client.organization(`/api/volunteers/applications?${query}`, 'GET') as unknown as Promise<VolunteerApplicationPage>
  },
  async application(id: string) {
    const identity = await authService.restore(); if (!identity) throw new Error('SESSION_EXPIRED')
    return client.organization(`/api/volunteers/applications/${encodeURIComponent(id)}`, 'GET') as Promise<Record<string, unknown>>
  },
  async profiles(params: { page?: number; limit?: number; search?: string; departmentId?: string; projectId?: string; unassignedOnly?: boolean } = {}) {
    const identity = await authService.restore(); if (!identity) throw new Error('SESSION_EXPIRED')
    const query = new URLSearchParams(); for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value))
    return client.organization(`/api/volunteers/profiles?${query}`, 'GET') as unknown as Promise<VolunteerProfilePage>
  },
  async profile(id: string) {
    const identity = await authService.restore(); if (!identity) throw new Error('SESSION_EXPIRED')
    return client.organization(`/api/volunteers/profiles/${encodeURIComponent(id)}`, 'GET') as Promise<Record<string, unknown>>
  },
  payment(applicationId: string, paymentToken: string, departmentId: string) {
    return client.paymentRequest(`/api/volunteer-applications/${encodeURIComponent(applicationId)}/payments`, { departmentId }, paymentToken) as unknown as Promise<VolunteerPayment>
  },
  paymentStatus(applicationId: string, paymentReference: string, paymentToken: string) {
    return client.paymentRequest(`/api/volunteer-applications/${encodeURIComponent(applicationId)}/payments/${encodeURIComponent(paymentReference)}`, undefined, paymentToken, 'GET') as unknown as Promise<VolunteerPayment>
  },
  async paymentHistory(params: { page?: number; limit?: number; status?: string; from?: string; to?: string } = {}) {
    const identity = await authService.restore()
    if (!identity) throw new Error('SESSION_EXPIRED')
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
    const result = await client.organization(`/api/volunteer-payments/my-history?${query}`, 'GET') as unknown
    return mapVolunteerPaymentHistory(result) as VolunteerPaymentHistoryPage
  },
}
