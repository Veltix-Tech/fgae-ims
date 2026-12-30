import type { FinancePaymentService } from '../services/contracts/finance-payments-live'
import { authService } from './auth'
import { accounts } from './identities'
import { findAccount, readProfile, readRegisteredIdentities } from './credentials'
import {
  lockedOrganization,
  organizationAreas,
  organizationBranches,
  organizationPayments,
  organizationProjects,
  readOrganization,
  writeOrganization,
  type StoredPayment,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import type { Identity } from '../services/contracts/auth'
import {
  canInitiatePayment,
  canReadPaymentRecord,
  canReadPayments,
  mapPaymentDetail,
  mapPaymentInitiated,
  mapPayments,
  mapPaymentSummary,
  mapPaymentVerified,
  paymentVariant,
  validatePaymentCreate,
  type FeeOption,
  type PaymentRecord,
  type PaymentService,
} from '../services/contracts/payments'

// Provisional sample fee catalog (P08 — never confirmed organizational dues).
const demoFees: FeeOption[] = [
  {
    code: 'DEMO-MEM-ANNUAL',
    title: 'Sample annual membership fee',
    description: 'Demonstration dues item for review only; actual fees remain configurable under P08.',
    amountMinor: 15000,
    currency: 'ETB',
    provisional: true,
  },
  {
    code: 'DEMO-MEM-YOUTH',
    title: 'Sample youth membership fee',
    description: 'Demonstration youth dues item for review only; actual fees remain configurable under P08.',
    amountMinor: 5000,
    currency: 'ETB',
    provisional: true,
  },
]

function userMap(): Map<string, string> {
  const m = new Map<string, string>()
  for (const fixture of [...accounts, ...readRegisteredIdentities()]) {
    const resolved = findAccount(fixture.email) ?? fixture
    m.set(resolved.id, readProfile(resolved).name)
  }
  return m
}

function hydrate(stored: StoredPayment, store = readOrganization()): PaymentRecord {
  const names = userMap()
  const projectMap = new Map(organizationProjects(store).map(p => [p.id, p.name]))
  const branchMap = new Map(organizationBranches(store).map(b => [b.id, b.name]))
  const areaMap = new Map(organizationAreas(store).map(a => [a.id, a.name]))
  return {
    id: stored.id,
    title: stored.title,
    feeCode: stored.feeCode,
    payerId: stored.payerId,
    payerName: names.get(stored.payerId) ?? stored.payerId,
    projectId: stored.projectId,
    projectName: projectMap.get(stored.projectId) ?? stored.projectId,
    branchId: stored.branchId,
    branchName: branchMap.get(stored.branchId) ?? stored.branchId,
    areaId: stored.areaId,
    areaName: areaMap.get(stored.areaId) ?? stored.areaId,
    amountMinor: stored.amountMinor,
    currency: 'ETB',
    state: stored.state,
    channel: stored.channel,
    providerRef: stored.providerRef,
    receiptNumber: stored.receiptNumber,
    confirmedAt: stored.confirmedAt,
    version: stored.version,
    updatedAt: stored.updatedAt,
    canVerify: stored.state === 'PENDING',
  }
}

async function guardRead(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadPayments(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

async function guardInit(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canInitiatePayment(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

function totalsFor(records: PaymentRecord[]) {
  return {
    count: records.length,
    confirmedMinor: records.filter(r => r.state === 'SUCCESSFUL').reduce((s, r) => s + r.amountMinor, 0),
    pendingMinor: records.filter(r => r.state === 'PENDING').reduce((s, r) => s + r.amountMinor, 0),
  }
}

function resolveBranch(identity: Identity) {
  const branch = organizationBranches().find(b => b.id === 'fictional-branch-a') ?? organizationBranches()[0]!
  return { branchId: branch.id, branchName: branch.name, areaId: branch.areaId, payerId: identity.id }
}

export const paymentService: PaymentService = {
  async load(signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const records = organizationPayments(store)
      .filter(p => canReadPaymentRecord(identity, p))
      .map(p => hydrate(p, store))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))
    const branches = [...new Map(records.map(r => [r.branchId, { id: r.branchId, name: r.branchName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))
    return mapPayments(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        variant: paymentVariant(identity),
        canInitiate: canInitiatePayment(identity),
        totals: totalsFor(records),
        branches,
        records,
      },
      identity,
    )
  },

  async summary(signal) {
    const identity = await guardInit(signal)
    const b = resolveBranch(identity)
    return mapPaymentSummary(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        provisional: true,
        branchId: b.branchId,
        branchName: b.branchName,
        fees: demoFees,
        channels: ['MOBILE_MONEY', 'BANK_TRANSFER'],
      },
      identity,
    )
  },

  async detail(id, signal) {
    const identity = await guardRead(signal)
    const store = readOrganization()
    const found = organizationPayments(store).find(p => p.id === id)
    if (!found) throw new AreaError('NOT_FOUND')
    if (!canReadPaymentRecord(identity, found)) throw new AreaError('FORBIDDEN')
    return mapPaymentDetail(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        variant: paymentVariant(identity),
        record: hydrate(found, store),
      },
      identity,
      id,
    )
  },

  async initiate(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guardInit(signal)
      const next = validatePaymentCreate(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'payment-init', ...rest })
      const store = readOrganization()
      const receipt = store.paymentReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapPaymentInitiated(
          { ...(receipt.result as { record: PaymentRecord }), replayed: true },
          identity,
        )
      }

      const fee = demoFees.find(f => f.code === next.feeCode)
      if (!fee) throw new AreaError('VALIDATION')

      const current = await guardInit(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const b = resolveBranch(identity)
      const at = new Date().toISOString()
      const id = `payment-${crypto.randomUUID().slice(0, 8)}`
      const created: StoredPayment = {
        id,
        title: fee.title,
        feeCode: fee.code,
        payerId: identity.id,
        projectId: 'fictional-project-a',
        branchId: b.branchId,
        areaId: b.areaId,
        amountMinor: fee.amountMinor,
        state: 'PENDING',
        channel: next.channel,
        providerRef: `PROV-${id.slice(-6).toUpperCase()}`,
        receiptNumber: null,
        confirmedAt: null,
        version: 1,
        updatedAt: at,
      }
      const list = organizationPayments(store)
      const nextStore = { ...store, payments: [...list, created] }
      const record = hydrate(created, nextStore)
      const result = { record, replayed: false }
      writeOrganization({
        ...nextStore,
        paymentReceipts: {
          ...store.paymentReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: created.id, result },
        },
      })
      return mapPaymentInitiated(result, identity)
    })
  },

  async verify(id, signal) {
    return lockedOrganization(async () => {
      const identity = await guardRead(signal)
      const store = readOrganization()
      const list = organizationPayments(store)
      const target = list.find(p => p.id === id)
      if (!target) throw new AreaError('NOT_FOUND')
      if (!canReadPaymentRecord(identity, target)) throw new AreaError('FORBIDDEN')
      if (target.state !== 'PENDING') return mapPaymentVerified({ record: hydrate(target, store) }, identity, id)

      const current = await guardRead(signal)
      if (current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()

      const at = new Date().toISOString()
      const updated: StoredPayment = {
        ...target,
        state: 'SUCCESSFUL',
        receiptNumber: `RCT-${target.id.slice(-6).toUpperCase()}`,
        confirmedAt: at,
        version: target.version + 1,
        updatedAt: at,
      }
      const nextStore = {
        ...store,
        payments: list.map(p => (p.id === updated.id ? updated : p)),
      }
      writeOrganization(nextStore)
      return mapPaymentVerified({ record: hydrate(updated, nextStore) }, identity, id)
    })
  },
}

const unsupportedFinancePayment = async (): Promise<never> => {
  throw new AreaError('UNAVAILABLE')
}

export const financePaymentService: FinancePaymentService = {
  list: unsupportedFinancePayment,
  dashboard: unsupportedFinancePayment,
  detail: unsupportedFinancePayment,
}
