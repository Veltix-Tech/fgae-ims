import type { Identity } from './auth'
import { AreaError } from './areas'
import { isGlobalAdmin } from './participant-overview'

export const organizationStatuses = ['ACTIVE', 'INACTIVE'] as const
export type OrganizationStatus = typeof organizationStatuses[number]

export function canManageOrganizations(identity: Identity): boolean {
  return identity.accountState === 'ACTIVE' && !identity.mustChangePassword && isGlobalAdmin(identity)
}

export interface OrganizationRecord {
  id: string
  code: string
  name: string
  description: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  status: OrganizationStatus
  version: number
  updatedAt: string
}

export interface OrganizationSnapshot {
  identity: Identity
  ownerId: string
  complete: true
  generatedAt: string
  records: OrganizationRecord[]
}

export interface OrganizationWriteInput {
  id?: string
  version?: number
  code: string
  name: string
  description: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  status: OrganizationStatus
  idempotencyKey: string
}

export interface OrganizationService {
  load(signal?: AbortSignal): Promise<OrganizationSnapshot>
  create(
    input: Omit<OrganizationWriteInput, 'id' | 'version'>,
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: OrganizationRecord; replayed: boolean }>
  update(
    input: OrganizationWriteInput & { id: string; version: number },
    signal?: AbortSignal,
  ): Promise<{ identity: Identity; record: OrganizationRecord; replayed: boolean }>
}

const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const instant = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))
const optText = (v: string | null | undefined, max: number) => {
  const s = (v ?? '').trim()
  return s ? s.slice(0, max + 1) : null
}
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const hasSecretKey = (v: unknown) =>
  !!v && typeof v === 'object' && ['password', 'salt', 'digest', 'hash', 'token', 'secret'].some(k => k in v)
const fail = (): never => { throw new AreaError('INVALID_RESPONSE') }
const validStatuses = new Set<OrganizationStatus>(organizationStatuses)

export function validateOrganizationInput<T extends Omit<OrganizationWriteInput, 'id' | 'version'>>(input: T): T {
  if (hasSecretKey(input)) throw new AreaError('VALIDATION')
  const code = input.code.trim().toUpperCase()
  const name = input.name.trim()
  const description = optText(input.description, 1000)
  const email = optText(input.email, 255)
  const phone = optText(input.phone, 30)
  const website = optText(input.website, 255)
  const address = optText(input.address, 500)
  if (
    !code || code.length > 50 || !/^[A-Z0-9_-]+$/.test(code) ||
    !name || name.length > 150 ||
    (description !== null && description.length > 1000) ||
    (email !== null && (email.length > 255 || !emailRe.test(email))) ||
    (phone !== null && phone.length > 30) ||
    (website !== null && (website.length > 255 || !/^https?:\/\//i.test(website))) ||
    (address !== null && address.length > 500) ||
    !validStatuses.has(input.status) ||
    !text(input.idempotencyKey) || input.idempotencyKey.length > 100
  ) throw new AreaError('VALIDATION')
  return { ...input, code, name, description, email, phone, website, address }
}

function validRecord(r: OrganizationRecord): boolean {
  return (
    !!r && !hasSecretKey(r) &&
    text(r.id) && text(r.code) && text(r.name) &&
    validStatuses.has(r.status) &&
    Number.isSafeInteger(r.version) && r.version >= 1 &&
    instant(r.updatedAt)
  )
}

export function mapOrganizations(value: unknown, identity: Identity): OrganizationSnapshot {
  const d = value as OrganizationSnapshot
  if (!canManageOrganizations(identity)) return fail()
  if (!d || hasSecretKey(d) || d.ownerId !== identity.id || d.complete !== true || !instant(d.generatedAt) || !Array.isArray(d.records)) {
    return fail()
  }
  const seen = new Set<string>()
  for (const r of d.records) {
    if (!validRecord(r) || seen.has(r.id)) return fail()
    seen.add(r.id)
  }
  return { ...d, identity }
}

export function mapOrganizationSaved(value: unknown, identity: Identity) {
  const d = value as { record: OrganizationRecord; replayed: boolean }
  if (!canManageOrganizations(identity)) return fail()
  if (!d || hasSecretKey(d) || typeof d.replayed !== 'boolean' || !validRecord(d.record)) return fail()
  return { identity, record: d.record, replayed: d.replayed }
}
