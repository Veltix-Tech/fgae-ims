import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import { canReadBudgets, mapBudgets, type BudgetService } from '../contracts/budgets'

export const budgetService: BudgetService = {
  async load(signal) {
    const identity = await authService.restore(signal)
    if (!identity) throw new AreaError('SESSION_EXPIRED')
    if (!canReadBudgets(identity)) throw new AreaError('FORBIDDEN')
    return mapBudgets(await client.organization('/budgets', 'GET', undefined, signal), identity)
  },
}
