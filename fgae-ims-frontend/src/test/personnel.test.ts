import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { authService } from '../mocks/auth'
import { hrOverviewService } from '../mocks/hr-overview'
import { personnelService } from '../mocks/personnel'
import { accounts } from '../mocks/identities'
import { organizationKey } from '../mocks/organization-store'
import { personnelCopy } from '../features/personnel/copy'
import { AuthClient } from '../services/http/auth-client'
import {
  canReadPersonnel,
  mapPersonnel,
  mapPersonnelDetail,
  mapPersonnelUpdated,
  personnelEditBlocked,
  validatePersonnelEdit,
} from '../services/contracts/personnel'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterAll(() => vi.unstubAllGlobals())

const login = (email = 'hr@example.test') => authService.signIn({ email, password: 'Demo-only-2026!' })

describe('PERSON-01, PERSON-02 and PERSON-03 personnel directory and maintenance', () => {
  it('enforces all 10 role permissions, HR branch scope isolation and secret exclusion', async () => {
    await expect(personnelService.load()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })

    for (const acc of accounts) {
      const ready = acc.accountState === 'ACTIVE' && !acc.mustChangePassword
      const allowed = ready && acc.grants.some(g =>
        (g.role === 'SUPER_ADMIN' && g.scope.kind === 'global') ||
        (g.role === 'HR' && ['global', 'area', 'branch'].includes(g.scope.kind)))
      expect(canReadPersonnel(acc)).toBe(allowed)
    }

    // Scoped HR sees only fictional-branch-a (3 records) and cannot inspect branch B records
    await login('hr@example.test')
    const hrSnap = await personnelService.load()
    expect(hrSnap.branches.map(b => b.id)).toEqual(['fictional-branch-a'])
    expect(hrSnap.records.map(r => r.id).sort()).toEqual(['synthetic-staff-1', 'synthetic-staff-2', 'synthetic-staff-3'])
    await expect(personnelService.detail('synthetic-staff-4')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(personnelService.detail('missing-person')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(JSON.stringify(hrSnap.records)).not.toMatch(/password|salt|digest|token|birthDate|gender/)

    // Super Admin sees all 5 records across both branches
    await login('super.admin@example.test')
    const saSnap = await personnelService.load()
    expect(saSnap.branches).toHaveLength(2)
    expect(saSnap.records).toHaveLength(5)

    // Other 8 roles and first-login HR denied
    for (const email of [
      'area.manager@example.test',
      'branch.manager@example.test',
      'volunteer.manager@example.test',
      'field.supervisor@example.test',
      'finance.officer@example.test',
      'volunteer@example.test',
      'project.manager@example.test',
      'member@example.test',
      'first.hr@example.test',
    ]) {
      await login(email)
      await expect(personnelService.load()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('maintains ownership, confirmation guards, optimistic conflicts, replay, storage rollback and HR overview sync', async () => {
    const hr = await login('hr@example.test')
    const d1 = await personnelService.detail('synthetic-staff-1')
    expect(d1.record.linkedAccount).toBe(true)
    expect(d1.record.needsContact).toBe(true)

    // Linked account name remains read-only even if caller attempts changing it
    const updatedHr = await personnelService.update({
      id: 'synthetic-staff-1',
      version: d1.record.version,
      name: 'Attempted overwrite',
      jobTitle: d1.record.jobTitle,
      department: d1.record.department,
      contactPhone: '+251911223344',
      emergencyContact: 'HR Desk (+251110000111)',
      branchId: d1.record.branchId,
      employment: 'ACTIVE',
      notes: 'Added work contact phone.',
      documents: [...d1.record.documents, { id: 'doc-id-1', label: 'contact-sheet.pdf', uploadedAt: '2026-11-15T10:00:00Z' }],
      reason: 'Recorded verified work contact phone and sheet.',
      confirmed: false,
      idempotencyKey: 'pers-key-1',
    })
    expect(updatedHr.replayed).toBe(false)
    expect(updatedHr.record.name).toBe('Demo 2')
    expect(updatedHr.record.needsContact).toBe(false)
    expect(updatedHr.record.history).toHaveLength(1)

    // Replay returns original result; mismatched payload fails CONFLICT
    const replay = await personnelService.update({
      id: 'synthetic-staff-1',
      version: d1.record.version,
      name: 'Attempted overwrite',
      jobTitle: d1.record.jobTitle,
      department: d1.record.department,
      contactPhone: '+251911223344',
      emergencyContact: 'HR Desk (+251110000111)',
      branchId: d1.record.branchId,
      employment: 'ACTIVE',
      notes: 'Added work contact phone.',
      documents: [...d1.record.documents, { id: 'doc-id-1', label: 'contact-sheet.pdf', uploadedAt: '2026-11-15T10:00:00Z' }],
      reason: 'Recorded verified work contact phone and sheet.',
      confirmed: false,
      idempotencyKey: 'pers-key-1',
    })
    expect(replay.replayed).toBe(true)
    await expect(personnelService.update({
      id: 'synthetic-staff-1',
      version: d1.record.version,
      name: d1.record.name,
      jobTitle: 'Different title',
      department: d1.record.department,
      contactPhone: '+251911223344',
      emergencyContact: d1.record.emergencyContact,
      branchId: d1.record.branchId,
      employment: 'ACTIVE',
      notes: d1.record.notes,
      documents: d1.record.documents,
      reason: 'Changed payload with same key.',
      confirmed: false,
      idempotencyKey: 'pers-key-1',
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Propagates immediately to HrOverview (needsContact drops from 1 to 0)
    const hrOverviewAfter = (await hrOverviewService.load()).overview
    expect(hrOverviewAfter.counts.needsContact).toBe(0)

    // Stale version conflict rejected cleanly
    await expect(personnelService.update({
      id: 'synthetic-staff-1',
      version: 1,
      name: d1.record.name,
      jobTitle: 'Senior HR officer',
      department: d1.record.department,
      contactPhone: '+251911223344',
      emergencyContact: d1.record.emergencyContact,
      branchId: d1.record.branchId,
      employment: 'ACTIVE',
      notes: d1.record.notes,
      documents: d1.record.documents,
      reason: 'Attempt stale update.',
      confirmed: false,
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    // Unlinked staff name & job update + Super Admin branch transfer confirmation guard
    const sa = await login('super.admin@example.test')
    const d3 = await personnelService.detail('synthetic-staff-3')
    expect(personnelEditBlocked({
      id: d3.record.id,
      version: d3.record.version,
      name: d3.record.name,
      jobTitle: 'Outreach assistant',
      department: d3.record.department,
      contactPhone: d3.record.contactPhone,
      emergencyContact: d3.record.emergencyContact,
      branchId: 'fictional-branch-b',
      employment: 'ACTIVE',
      notes: d3.record.notes,
      documents: d3.record.documents,
      reason: 'Transfer to Demo branch B.',
      confirmed: false,
    }, d3.record, { identity: sa, branches: d3.branches })).toBe('confirmRequired')

    // HR branch A cannot transfer into branch B
    expect(personnelEditBlocked({
      id: d3.record.id,
      version: d3.record.version,
      name: d3.record.name,
      jobTitle: 'Outreach assistant',
      department: d3.record.department,
      contactPhone: d3.record.contactPhone,
      emergencyContact: d3.record.emergencyContact,
      branchId: 'fictional-branch-b',
      employment: 'ACTIVE',
      notes: d3.record.notes,
      documents: d3.record.documents,
      reason: 'Unauthorized cross-branch transfer.',
      confirmed: true,
    }, d3.record, { identity: hr, branches: d3.branches })).toBe('forbidden')

    // Storage failure rolls back cleanly
    const beforeStorage = localStorage.getItem(organizationKey)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await expect(personnelService.update({
      id: d3.record.id,
      version: d3.record.version,
      name: 'Demo personnel A Updated',
      jobTitle: 'Outreach assistant',
      department: d3.record.department,
      contactPhone: d3.record.contactPhone,
      emergencyContact: d3.record.emergencyContact,
      branchId: 'fictional-branch-a',
      employment: 'ACTIVE',
      notes: d3.record.notes,
      documents: d3.record.documents,
      reason: 'Should fail on storage quota.',
      confirmed: false,
      idempotencyKey: crypto.randomUUID(),
    })).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    spy.mockRestore()
    expect(localStorage.getItem(organizationKey)).toBe(beforeStorage)

    // Live AuthClient GET/PUT validation & secret key rejection
    const liveReq = {
      id: 'synthetic-staff-1',
      version: d1.record.version,
      name: d1.record.name,
      jobTitle: d1.record.jobTitle,
      department: d1.record.department,
      contactPhone: '+251911223344',
      emergencyContact: 'HR Desk (+251110000111)',
      branchId: d1.record.branchId,
      employment: 'ACTIVE' as const,
      notes: 'Added work contact phone.',
      documents: [...d1.record.documents, { id: 'doc-id-1', label: 'contact-sheet.pdf', uploadedAt: '2026-11-15T10:00:00Z' }],
      reason: 'Recorded verified work contact phone and sheet.',
      confirmed: false,
      idempotencyKey: crypto.randomUUID(),
    }
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response(JSON.stringify({ success: true, data: { record: updatedHr.record, snapshot: updatedHr.snapshot, replayed: false } }), { status: 200 })
      return new Response(JSON.stringify({ success: true, data: updatedHr.snapshot }), { status: 200 })
    })
    const liveClient = new AuthClient('/api', fetcher as unknown as typeof fetch)
    expect(mapPersonnel(await liveClient.organization('/personnel', 'GET'), hr).records).toHaveLength(3)
    expect(mapPersonnelDetail(d1, hr, 'synthetic-staff-1').record.id).toBe('synthetic-staff-1')
    expect(mapPersonnelUpdated(await liveClient.organization('/personnel/synthetic-staff-1', 'PUT', liveReq), hr, liveReq).record.version).toBe(2)
    expect(() => validatePersonnelEdit({ ...liveReq, password: 'x' } as never)).toThrow()
  })

  it('maintains EN/AM personnelCopy key parity without Ethiopic full stops', () => {
    expect(Object.keys(personnelCopy.am).sort()).toEqual(Object.keys(personnelCopy.en).sort())
    for (const v of Object.values(personnelCopy.am)) {
      expect(v.trim().length).toBeGreaterThan(0)
      expect(v).not.toContain('።')
    }
  })
})
