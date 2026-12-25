import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { accounts } from '../mocks/identities'
import { auditService } from '../mocks/audit'
import { settingsService } from '../mocks/settings'
import { organizationConflictPolicy, organizationKey } from '../mocks/organization-store'
import { auditCopy } from '../features/audit/copy'
import { settingsCopy } from '../features/settings/copy'
import { AuthClient } from '../services/http/auth-client'
import { buildAuditCsv, canReadAudit, mapAudit } from '../services/contracts/audit'
import { canManageSettings, mapSettings, mapSettingsSaved, validateSettingsUpdate } from '../services/contracts/settings'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
beforeEach(() => {
  localStorage.removeItem(organizationKey)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email: string) => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('AUDIT-01 and SETTINGS-01 global admin guards, audited updates, and CSV safety', () => {
  it('restricts both pages strictly to active global Super Admin', async () => {
    await expect(auditService.load({})).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
    await expect(settingsService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const expected =
        acc.accountState === 'ACTIVE' &&
        !acc.mustChangePassword &&
        acc.grants.some(g => g.role === 'SUPER_ADMIN' && g.scope.kind === 'global')
      expect(canReadAudit(acc)).toBe(expected)
      expect(canManageSettings(acc)).toBe(expected)
    }

    for (const email of [
      'hr@example.test',
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'finance.officer@example.test',
      'project.manager@example.test',
      'volunteer@example.test',
      'member@example.test',
      'pending@example.test',
      'first.volunteer@example.test',
    ]) {
      await login(email)
      await expect(auditService.load({})).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(settingsService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('persists policy settings with optimistic versioning, idempotent replay, quota rollback, and surfaces entries in audit', async () => {
    await login('super.admin@example.test')

    const initial = await settingsService.load()
    expect(initial.settings.vmReviewMode).toBe('PEER_REQUIRED')
    expect(initial.settings.assignmentConflictPolicy).toBe('WARN_ALLOW')
    expect(initial.settings.version).toBe(1)

    expect(() => validateSettingsUpdate({
      version: 1,
      vmReviewMode: 'SUPER_ADMIN_ONLY',
      membershipRenewalEnabled: true,
      membershipNote: '',
      feesEnabled: true,
      annualFeeMinor: 20000,
      youthFeeMinor: 7500,
      feeRequiredBeforeApproval: false,
      assignmentConflictPolicy: 'BLOCK',
      reason: 'bad',
      idempotencyKey: 'k-short',
    })).toThrow('VALIDATION')

    const input = validateSettingsUpdate({
      version: 1,
      vmReviewMode: 'SUPER_ADMIN_ONLY',
      membershipRenewalEnabled: true,
      membershipNote: 'Renewals require board approval.',
      feesEnabled: true,
      annualFeeMinor: 20000,
      youthFeeMinor: 7500,
      feeRequiredBeforeApproval: false,
      assignmentConflictPolicy: 'BLOCK',
      reason: 'Confirmed updated governance baseline for demo review.',
      idempotencyKey: 'set-key-1',
    })

    const origSetItem = Storage.prototype.setItem
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    })
    try {
      await expect(settingsService.update({ ...input, idempotencyKey: 'set-quota' })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    } finally {
      spy.mockRestore()
      Storage.prototype.setItem = origSetItem
    }
    expect((await settingsService.load()).settings.version).toBe(1)

    const saved = await settingsService.update(input)
    expect(saved.replayed).toBe(false)
    expect(saved.settings.version).toBe(2)
    expect(organizationConflictPolicy()).toBe('BLOCK')

    const replay = await settingsService.update(input)
    expect(replay.replayed).toBe(true)
    expect(replay.history).toHaveLength(1)

    // Stale version conflict
    await expect(settingsService.update({ ...input, idempotencyKey: 'set-stale-2', version: 1 })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Verify change appears in AUDIT-01
    const audit = await auditService.load({ module: 'SETTINGS' })
    expect(audit.entries).toHaveLength(1)
    expect(audit.entries[0]!.reason).toContain('Confirmed updated governance baseline')

    const csv = buildAuditCsv({
      snapshot: audit,
      headers: { at: 'When', module: 'Module', action: 'Action', record: 'Record', actor: 'Actor', reason: 'Reason' },
      meta: { generatedLabel: 'Generated', timezoneLabel: 'Timezone', rowsLabel: 'Rows' },
      moduleLabel: m => m,
    })
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('Africa/Addis_Ababa')
    expect(csv).not.toContain('password')
  })

  it('validates live AuthClient mappers strictly and checks EN/AM copy parity without Ethiopic full stops', async () => {
    const admin = accounts.find(a => a.email === 'super.admin@example.test')!
    const settingsPayload = {
      vmReviewMode: 'PEER_REQUIRED' as const,
      membershipRenewalEnabled: false,
      membershipNote: '',
      feesEnabled: true,
      annualFeeMinor: 15000,
      youthFeeMinor: 5000,
      feeRequiredBeforeApproval: false,
      assignmentConflictPolicy: 'WARN_ALLOW' as const,
      version: 1,
      updatedAt: '2026-12-20T09:00:00Z',
    }
    const auditPayload = {
      ownerId: admin.id,
      complete: true as const,
      generatedAt: '2026-12-20T09:00:00Z',
      timezone: 'Africa/Addis_Ababa' as const,
      filters: { q: '', module: '', from: '', to: '' },
      entries: [{
        id: 'aud-1',
        module: 'SETTINGS' as const,
        recordId: 'policy-settings',
        recordTitle: 'Policy settings',
        action: 'SETTINGS_UPDATE',
        actorName: admin.name,
        at: '2026-12-20T09:00:00Z',
        reason: 'Approved update.',
        href: '/settings',
      }],
    }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: auditPayload }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { ownerId: admin.id, generatedAt: auditPayload.generatedAt, provisional: true, settings: settingsPayload, history: [] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { settings: { ...settingsPayload, version: 2 }, history: [], replayed: false } }), { status: 200 }))
    const client = new AuthClient('/api', fetcher)
    const rawAud = await client.organization('/audit', 'GET')
    const rawSet = await client.organization('/settings', 'GET')
    const rawSave = await client.organization('/settings', 'PUT', { idempotencyKey: 'k1' })
    expect(mapAudit(rawAud, admin).entries).toHaveLength(1)
    expect(mapSettings(rawSet, admin).settings.version).toBe(1)
    expect(mapSettingsSaved(rawSave, admin).settings.version).toBe(2)

    // Reject credential leak inside audit payload
    expect(() => mapAudit({ ...auditPayload, entries: [{ ...auditPayload.entries[0]!, password: 'leak' }] }, admin)).toThrow('INVALID_RESPONSE')

    expect(Object.keys(auditCopy.am).sort()).toEqual(Object.keys(auditCopy.en).sort())
    expect(Object.keys(settingsCopy.am).sort()).toEqual(Object.keys(settingsCopy.en).sort())
    expect(JSON.stringify(auditCopy.am)).not.toContain('።')
    expect(JSON.stringify(settingsCopy.am)).not.toContain('።')
  })
})
