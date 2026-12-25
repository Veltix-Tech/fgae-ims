import { authService } from './auth'
import {
  lockedOrganization,
  organizationRecords,
  readOrganization,
  writeOrganization,
  type StoredOrganizationRecord,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  canManageOrganizations,
  mapOrganizationSaved,
  mapOrganizations,
  validateOrganizationInput,
  type OrganizationRecord,
  type OrganizationService,
} from '../services/contracts/organizations'

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canManageOrganizations(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const organizationService: OrganizationService = {
  async load(signal) {
    const identity = await guard(signal)
    const records = organizationRecords().sort((a, b) => a.name.localeCompare(b.name))
    return mapOrganizations(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        records,
      },
      identity,
    )
  },

  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateOrganizationInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'org-create', ...rest })
      const store = readOrganization()
      const receipt = store.organizationReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapOrganizationSaved({ ...(receipt.result as { record: OrganizationRecord }), replayed: true }, identity)
      }

      const list = organizationRecords(store)
      if (list.some(o => o.code.toUpperCase() === next.code.toUpperCase())) throw new AreaError('DUPLICATE')

      const created: StoredOrganizationRecord = {
        id: `org-${crypto.randomUUID().slice(0, 8)}`,
        code: next.code,
        name: next.name,
        description: next.description,
        email: next.email,
        phone: next.phone,
        website: next.website,
        address: next.address,
        status: next.status,
        version: 1,
        updatedAt: new Date().toISOString(),
      }
      const result = { record: created, replayed: false }
      writeOrganization({
        ...store,
        organizations: [...list, created],
        organizationReceipts: {
          ...store.organizationReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapOrganizationSaved(result, identity)
    })
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateOrganizationInput(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'org-update', ...rest })
      const store = readOrganization()
      const receipt = store.organizationReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapOrganizationSaved({ ...(receipt.result as { record: OrganizationRecord }), replayed: true }, identity)
      }

      const list = organizationRecords(store)
      const target = list.find(o => o.id === input.id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (target.version !== input.version) throw new AreaError('CONFLICT')
      if (list.some(o => o.id !== target.id && o.code.toUpperCase() === next.code.toUpperCase())) {
        throw new AreaError('DUPLICATE')
      }

      const updated: StoredOrganizationRecord = {
        ...target,
        code: next.code,
        name: next.name,
        description: next.description,
        email: next.email,
        phone: next.phone,
        website: next.website,
        address: next.address,
        status: next.status,
        version: target.version + 1,
        updatedAt: new Date().toISOString(),
      }
      const result = { record: updated, replayed: false }
      writeOrganization({
        ...store,
        organizations: list.map(o => (o.id === updated.id ? updated : o)),
        organizationReceipts: {
          ...store.organizationReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: updated.id, result },
        },
      })
      return mapOrganizationSaved(result, identity)
    })
  },
}
