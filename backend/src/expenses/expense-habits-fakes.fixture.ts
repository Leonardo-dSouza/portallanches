import type {
  ExpenseHabitsSource,
  PastExpense,
} from './expense-habits.source.js';
import type { FakeExpenseRepository } from './expense-fakes.fixture.js';
import type { ControlledSupply } from './expenses.api.js';

/** Lê os hábitos dos gastos guardados no repositório falso, como o Prisma lê do banco. */
export class FakeExpenseHabits implements ExpenseHabitsSource {
  uses = new Map<number, number>();
  readonly askedSince: Date[] = [];

  constructor(private readonly repo: FakeExpenseRepository) {}

  async typeUses(since: Date): Promise<ReadonlyMap<number, number>> {
    this.askedSince.push(since);
    return this.uses;
  }

  async controlledSupplies(): Promise<ControlledSupply[]> {
    return this.repo.supplies
      .filter((supply) => supply.active && supply.deductOnSale)
      .map(({ id, name, countUnit, packages }) => ({
        id,
        name,
        countUnit,
        packages,
      }));
  }

  async lastWithSupply(supplyId: number): Promise<PastExpense | null> {
    const ids = this.repo.items
      .filter((item) => item.supplyId === supplyId)
      .map((item) => item.expenseId);
    return this.last((expense) => ids.includes(expense.id));
  }

  async lastWithItem(item: string): Promise<PastExpense | null> {
    const wanted = item.toLowerCase();
    return this.last(({ description }) => {
      const text = (description ?? '').toLowerCase();
      return text === wanted || text.startsWith(`${wanted} · `);
    });
  }

  private last(
    matches: (expense: FakeExpenseRepository['records'][number]) => boolean,
  ): PastExpense | null {
    const found = this.repo.records.findLast(
      (expense) => expense.canceledAt === null && matches(expense),
    );
    if (!found) return null;
    const { expenseTypeId, description } = found;
    return { expenseTypeId, description };
  }
}
