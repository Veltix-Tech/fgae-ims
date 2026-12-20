import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canReadBudgets,
  canWriteBudgets,
  mapBudgetDetail,
  mapBudgetOptions,
  mapBudgets,
  mapBudgetSaved,
  validateBudgetCreate,
  validateBudgetEdit,
  type BudgetService,
} from '../contracts/budgets'

async function guardRead(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canReadBudgets(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

async function guardWrite(signal?: AbortSignal) {
  const identity = await guardRead(signal)
  if (!canWriteBudgets(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const budgetService: BudgetService = {
  async load(signal) {
    const identity = await guardRead(signal)
    return mapBudgets(await client.organization('/budgets', 'GET', undefined, signal), identity)
  },
  async options(signal) {
    const identity = await guardWrite(signal)
    return mapBudgetOptions(await client.organization('/budgets/options', 'GET', undefined, signal), identity)
  },
  async detail(id, signal) {
    const identity = await guardRead(signal)
    return mapBudgetDetail(
      await client.organization(`/budgets/${encodeURIComponent(id)}`, 'GET', undefined, signal),
      identity,
      id,
    )
  },
  async create(input, signal) {
    const identity = await guardWrite(signal)
    const next = validateBudgetCreate(input)
    return mapBudgetSaved(
      await client.organization('/budgets', 'POST', next, signal),
      identity,
      { code: next.code, status: 'ACTIVE' },
    )
  },
  async update(input, signal) {
    const identity = await guardWrite(signal)
    const next = validateBudgetEdit(input)
    return mapBudgetSaved(
      await client.organization(`/budgets/${encodeURIComponent(next.id)}`, 'PUT', next, signal),
      identity,
      { id: next.id, version: next.version, code: next.code, status: next.status },
    )
  },
}
