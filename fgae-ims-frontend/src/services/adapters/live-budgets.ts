import { AreaError } from "../contracts/areas";
import type { BudgetService } from "../contracts/budgets";

const unavailable = async (): Promise<never> => {
  throw new AreaError("UNAVAILABLE");
};

export const budgetService: BudgetService = {
  load: unavailable,
  options: unavailable,
  detail: unavailable,
  create: unavailable,
  update: unavailable,
};
