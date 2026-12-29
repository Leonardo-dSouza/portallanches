import type { ControlledSupply } from './expenses.api.js';

export const EXPENSE_HABITS = Symbol('EXPENSE_HABITS');

export interface PastExpense {
  expenseTypeId: number;
  description: string | null;
}

/** O que os gastos já lançados ensinam, para o bot sugerir em vez de perguntar. */
export interface ExpenseHabitsSource {
  /** Quantos gastos não cancelados cada tipo teve desde a data; tipo sem gasto fica de fora. */
  typeUses(since: Date): Promise<ReadonlyMap<number, number>>;
  controlledSupplies(): Promise<ControlledSupply[]>;
  lastWithSupply(supplyId: number): Promise<PastExpense | null>;
  /** Descrição igual ao item ou começando por "item · ", sem ligar para maiúsculas. */
  lastWithItem(item: string): Promise<PastExpense | null>;
}
