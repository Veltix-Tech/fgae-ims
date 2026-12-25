import { authService } from './auth'
import {
  lockedOrganization,
  organizationConflictPolicy,
  readOrganization,
  writeOrganization,
  type StoredSettings,
  type StoredSettingsHistory,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  canManageSettings,
  mapSettings,
  mapSettingsSaved,
  validateSettingsUpdate,
  type PolicySettings,
  type SettingsService,
} from '../services/contracts/settings'

function currentSettings(store = readOrganization()): PolicySettings {
  const s = store.settings
  return {
    vmReviewMode: s?.vmReviewMode ?? 'PEER_REQUIRED',
    membershipRenewalEnabled: s?.membershipRenewalEnabled ?? false,
    membershipNote: s?.membershipNote ?? '',
    feesEnabled: s?.feesEnabled ?? true,
    annualFeeMinor: s?.annualFeeMinor ?? 15000,
    youthFeeMinor: s?.youthFeeMinor ?? 5000,
    feeRequiredBeforeApproval: s?.feeRequiredBeforeApproval ?? false,
    assignmentConflictPolicy: s?.assignmentConflictPolicy ?? organizationConflictPolicy(store),
    version: s?.version ?? 1,
    updatedAt: s?.updatedAt ?? '2026-11-01T08:00:00Z',
  }
}

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canManageSettings(identity)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return identity
}

export const settingsService: SettingsService = {
  async load(signal) {
    const identity = await guard(signal)
    const store = readOrganization()
    return mapSettings(
      {
        ownerId: identity.id,
        generatedAt: new Date().toISOString(),
        provisional: true,
        settings: currentSettings(store),
        history: store.settingsHistory ?? [],
      },
      identity,
    )
  },

  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateSettingsUpdate(input)
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'settings-update', ...rest })
      const store = readOrganization()
      const receipt = store.settingsReceipts?.[idempotencyKey]
      if (receipt) {
        if (receipt.actor !== identity.id || receipt.payload !== payload || !receipt.result) {
          throw new AreaError('CONFLICT')
        }
        return mapSettingsSaved(
          { ...(receipt.result as { settings: PolicySettings; history: StoredSettingsHistory[] }), replayed: true },
          identity,
        )
      }

      const existing = currentSettings(store)
      if (existing.version !== next.version) throw new AreaError('CONFLICT')

      const at = new Date().toISOString()
      const updated: StoredSettings = {
        vmReviewMode: next.vmReviewMode,
        membershipRenewalEnabled: next.membershipRenewalEnabled,
        membershipNote: next.membershipNote,
        feesEnabled: next.feesEnabled,
        annualFeeMinor: next.annualFeeMinor,
        youthFeeMinor: next.youthFeeMinor,
        feeRequiredBeforeApproval: next.feeRequiredBeforeApproval,
        assignmentConflictPolicy: next.assignmentConflictPolicy,
        version: existing.version + 1,
        updatedAt: at,
      }
      const entry: StoredSettingsHistory = {
        id: `set-hist-${crypto.randomUUID().slice(0, 8)}`,
        at,
        actorId: identity.id,
        actorName: identity.name,
        action: 'SETTINGS_UPDATE',
        reason: next.reason,
        summary: `P02=${next.vmReviewMode}; P04 renewal=${next.membershipRenewalEnabled}; P08 annual=${(next.annualFeeMinor / 100).toFixed(2)} ETB; overlap=${next.assignmentConflictPolicy}`,
      }
      const history = [entry, ...(store.settingsHistory ?? [])]
      const result = { settings: updated, history, replayed: false }
      writeOrganization({
        ...store,
        assignmentConflictPolicy: next.assignmentConflictPolicy,
        settings: updated,
        settingsHistory: history,
        settingsReceipts: {
          ...store.settingsReceipts,
          [idempotencyKey]: { actor: identity.id, payload, id: 'policy-settings', result },
        },
      })
      return mapSettingsSaved(result, identity)
    })
  },
}
