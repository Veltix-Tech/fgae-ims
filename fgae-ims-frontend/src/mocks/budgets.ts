import { authService } from './auth'
import {
  organizationAreas,
  organizationBranches,
  organizationBudgets,
  organizationProjects,
} from './organization-store'
import { AreaError } from '../services/contracts/areas'
import {
  canReadBudgetRecord,
  canReadBudgets,
  canWriteBudgets,
  mapBudgets,
  type BudgetRecord,
  type BudgetService,
} from '../services/contracts/budgets'

export const budgetService: BudgetService = {
  async load(signal) {
    signal?.throwIfAborted()
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadBudgets(identity)) throw new AreaError('FORBIDDEN')
    signal?.throwIfAborted()

    const projectMap = new Map(organizationProjects().map(p => [p.id, p.name]))
    const branchMap = new Map(organizationBranches().map(b => [b.id, b.name]))
    const areaMap = new Map(organizationAreas().map(a => [a.id, a.name]))

    const records: BudgetRecord[] = organizationBudgets()
      .filter(b => canReadBudgetRecord(identity, b))
      .map(b => ({
        id: b.id,
        code: b.code,
        title: b.title,
        projectId: b.projectId,
        projectName: projectMap.get(b.projectId) ?? b.projectId,
        branchId: b.branchId,
        branchName: branchMap.get(b.branchId) ?? b.branchId,
        areaId: b.areaId,
        areaName: areaMap.get(b.areaId) ?? b.areaId,
        allocatedMinor: b.allocatedMinor,
        committedMinor: b.committedMinor,
        availableMinor: b.availableMinor,
        currency: 'ETB' as const,
        status: b.status,
        fiscalYear: b.fiscalYear,
        notes: b.notes,
        version: b.version,
        updatedAt: b.updatedAt,
      }))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title))

    const totals = {
      count: records.length,
      allocatedMinor: records.reduce((s, r) => s + r.allocatedMinor, 0),
      committedMinor: records.reduce((s, r) => s + r.committedMinor, 0),
      availableMinor: records.reduce((s, r) => s + r.availableMinor, 0),
    }

    const projects = [...new Map(records.map(r => [r.projectId, { id: r.projectId, name: r.projectName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))
    const branches = [...new Map(records.map(r => [r.branchId, { id: r.branchId, name: r.branchName }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name))

    return mapBudgets(
      {
        ownerId: identity.id,
        complete: true,
        generatedAt: new Date().toISOString(),
        canWrite: canWriteBudgets(identity),
        totals,
        projects,
        branches,
        records,
      },
      identity,
    )
  },
}
