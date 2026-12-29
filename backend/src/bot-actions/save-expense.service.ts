import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { dayMonth } from '../assistant/domain/card-format.js';
import { formatCents } from '../common/money.js';
import {
  MANUAL_EXPENSE_ENTRY,
  type ManualExpense,
  type ManualExpenseEntry,
  type ManualExpenseItem,
} from '../expenses/expenses.api.js';
import type { ActionReply } from './bot-actions.api.js';
import type { ActionDraft, ExpenseDetails } from './domain/expense-draft.js';
import { linePaid, paidCents } from './domain/expense-money.js';
import { plainReply, prefixed } from './domain/expense-questions.js';
import { savedText } from './domain/expense-summary.js';
import { expenseDescription } from './domain/expense-text.js';
import { DraftLinesService } from './draft-lines.service.js';
import { ExpenseViewService } from './expense-view.service.js';
import {
  ACTION_DRAFTS,
  type ActionDraftRepository,
} from './persistence/action-draft-repository.js';

const NIGHT_CLOSED =
  'Essa noite foi fechada depois do resumo. Confira de novo:';
const TYPE_GONE = 'Esse tipo de gasto foi desativado. Escolha outro.';

/** Os insumos entram com o valor pago; o que é só gasto fica no valor e na descrição. */
export function itemsOf(details: ExpenseDetails): ManualExpenseItem[] {
  const paid = linePaid(details);
  return details.lines.flatMap(({ supply, quantity, packageName }, index) => {
    if (!supply || !quantity) return [];
    const amount = paid[index];
    return { supplyId: supply.id, typedAmount: quantity, packageName, amount };
  });
}

const expenseOf = (
  details: ExpenseDetails,
): Omit<ManualExpense, 'expenseTypeId'> => ({
  description: expenseDescription(details),
  amount: formatCents(paidCents(details)),
  items: itemsOf(details),
  businessDate: details.businessDate,
});

/** Grava o gasto do rascunho uma vez só: o gasto e o fim do rascunho são a mesma transação. */
@Injectable()
export class SaveExpenseService {
  constructor(
    @Inject(ACTION_DRAFTS) private readonly drafts: ActionDraftRepository,
    @Inject(MANUAL_EXPENSE_ENTRY) private readonly entry: ManualExpenseEntry,
    @Inject(DraftLinesService) private readonly lines: DraftLinesService,
    @Inject(ExpenseViewService) private readonly view: ExpenseViewService,
  ) {}

  /**
   * Lança `DraftTaken`, sem gravar nada, se o rascunho mudou ou já foi gravado.
   *
   * @example await saver.save(user, draft) // { text: 'Gasto #153 gravado: Gelo, R$ 20,00.', … }
   */
  async save(user: SessionUser, draft: ActionDraft): Promise<ActionReply> {
    const { details } = draft;
    const types = await this.entry.activeTypes();
    const type = types.find(({ id }) => id === details.expenseTypeId);
    if (!type) return this.withoutType(draft);
    const night = await this.entry.night(user, details.businessDate);
    if (night.closed && !details.nightClosed)
      return this.withClosedNight(user, draft);
    const stock = await this.lines.stockOf(details);
    const id = await this.record(user, draft, type.id);
    return plainReply(savedText(id, details, stock));
  }

  private async record(
    user: SessionUser,
    draft: ActionDraft,
    expenseTypeId: number,
  ): Promise<number> {
    const { details } = draft;
    const expense = { ...expenseOf(details), expenseTypeId };
    try {
      const saved = await this.entry.create(user, expense, (tx, id) =>
        this.drafts.finishIn(tx, draft, `gasto #${id}`),
      );
      return saved.id;
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      throw new ForbiddenException(
        `Você não pode lançar na noite de ${dayMonth(details.businessDate)}. Nada foi gravado.`,
      );
    }
  }

  private async withoutType(draft: ActionDraft): Promise<ActionReply> {
    const asked = this.view.waitingFor('type');
    const details = { ...draft.details, expenseTypeId: null, asked };
    const saved = await this.drafts.save(draft, details);
    return prefixed(TYPE_GONE, await this.view.types(saved, 0));
  }

  /** O resultado de uma noite fechada muda: a pessoa precisa ver isso antes. */
  private async withClosedNight(
    user: SessionUser,
    draft: ActionDraft,
  ): Promise<ActionReply> {
    const asked = this.view.waitingFor('confirm');
    const details = { ...draft.details, nightClosed: true, asked };
    const saved = await this.drafts.save(draft, details);
    return prefixed(NIGHT_CLOSED, await this.view.summary(user, saved));
  }
}
