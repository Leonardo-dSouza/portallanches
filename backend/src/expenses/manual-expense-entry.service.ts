import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { formatCents, toCents } from '../common/money.js';
import {
  EXPENSE_HABITS,
  type ExpenseHabitsSource,
  type PastExpense,
} from './expense-habits.source.js';
import {
  EXPENSE_REPOSITORY,
  type AfterExpenseSaved,
  type ExpenseRepository,
} from './expense-repository.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseService } from './expense.service.js';
import type {
  ControlledSupply,
  ExpenseNight,
  ManualExpense,
  ManualExpenseEntry,
} from './expenses.api.js';

const USE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** Grava o gasto sem nota pelo mesmo caminho da tela e diz o que os gastos anteriores sugerem. */
@Injectable()
export class ManualExpenseEntryService implements ManualExpenseEntry {
  constructor(
    @Inject(ExpenseService) private readonly expenses: ExpenseService,
    @Inject(ExpenseTypeService) private readonly types: ExpenseTypeService,
    @Inject(EXPENSE_REPOSITORY) private readonly records: ExpenseRepository,
    @Inject(EXPENSE_HABITS) private readonly habits: ExpenseHabitsSource,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async activeTypes(): Promise<{ id: number; name: string }[]> {
    const since = new Date(this.clock().getTime() - USE_WINDOW_MS);
    const [types, uses] = await Promise.all([
      this.types.list(),
      this.habits.typeUses(since),
    ]);
    const usesOf = (id: number) => uses.get(id) ?? 0;
    return types
      .filter(({ active }) => active)
      .sort((a, b) => usesOf(b.id) - usesOf(a.id))
      .map(({ id, name }) => ({ id, name }));
  }

  controlledSupplies(): Promise<ControlledSupply[]> {
    return this.habits.controlledSupplies();
  }

  lastLike({
    supplyId,
    item,
  }: {
    supplyId: number | null;
    item: string;
  }): Promise<PastExpense | null> {
    return supplyId === null
      ? this.habits.lastWithItem(item)
      : this.habits.lastWithSupply(supplyId);
  }

  async night(user: SessionUser, date?: string): Promise<ExpenseNight> {
    const { id, businessDate, status } = await this.closings.getFor(user, date);
    const expenses = await this.records.listByClosing(id);
    const cents = expenses
      .filter(({ canceledAt }) => canceledAt === null)
      .reduce((sum, { amount }) => sum + toCents(amount), 0);
    return {
      businessDate,
      closed: status === 'CLOSED',
      total: formatCents(cents),
    };
  }

  /**
   * @example await entry.create(user, { ...expense, items: [] }, (tx, id) => drafts.finishIn(tx, draft, `gasto #${id}`))
   */
  async create(
    user: SessionUser,
    { businessDate, items, ...fields }: ManualExpense,
    afterSaved: AfterExpenseSaved,
  ): Promise<{ id: number; amount: string }> {
    const entering = items.map((item) => ({ ...item, enterStock: true }));
    const body = { ...fields, items: entering };
    const saved = await this.expenses.create(
      user,
      body,
      businessDate,
      afterSaved,
    );
    return { id: saved.id, amount: saved.amount };
  }
}
