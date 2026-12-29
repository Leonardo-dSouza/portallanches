import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  MANUAL_EXPENSE_ENTRY,
  type ManualExpenseEntry,
} from '../expenses/expenses.api.js';
import type { ActionReply } from './bot-actions.api.js';
import { summaryButtons } from './domain/action-buttons.js';
import type { ActionDraft, ExpenseDetails } from './domain/expense-draft.js';
import {
  amountQuestion,
  DATE_TEXT,
  DISCOUNT_TEXT,
  itemQuestion,
  placeQuestion,
  plainReply,
  quantityQuestion,
  typeQuestion,
} from './domain/expense-questions.js';
import { summaryText } from './domain/expense-summary.js';
import { itemText, placeOf } from './domain/expense-text.js';
import type { Question } from './domain/next-question.js';
import { DraftLinesService } from './draft-lines.service.js';

/** Transforma o rascunho no que a pessoa vê: a pergunta que falta ou o resumo. Não grava nada. */
@Injectable()
export class ExpenseViewService {
  constructor(
    @Inject(MANUAL_EXPENSE_ENTRY) private readonly entry: ManualExpenseEntry,
    @Inject(DraftLinesService) private readonly lines: DraftLinesService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
  ) {}

  /**
   * @example await view.question(draft, { field: 'amount', line: 0 }) // { text: 'Quanto foi? …', … }
   */
  async question(
    draft: ActionDraft,
    { field, line }: Question,
  ): Promise<ActionReply> {
    const { details } = draft;
    switch (field) {
      case 'item':
        return itemQuestion(draft, line, await this.optionsAt(details, line));
      case 'quantity':
        return this.quantity(draft, line);
      case 'type':
        return this.types(draft, 0);
      case 'place':
        return placeQuestion(draft, await this.lastPlace(details));
      case 'amount':
        return amountQuestion(draft);
      case 'discount':
        return plainReply(DISCOUNT_TEXT);
      case 'date':
        return plainReply(DATE_TEXT);
    }
  }

  async types(draft: ActionDraft, page: number): Promise<ActionReply> {
    return typeQuestion(draft, await this.entry.activeTypes(), page);
  }

  /** O resumo com Confirmar, Corrigir e Cancelar; `paidBefore` em centavos, quando é uma correção. */
  async summary(
    user: SessionUser,
    draft: ActionDraft,
    paidBefore: number | null = null,
  ): Promise<ActionReply> {
    const { details } = draft;
    const [night, current, types, stock] = await Promise.all([
      this.entry.night(user, details.businessDate),
      this.entry.night(user),
      this.entry.activeTypes(),
      this.lines.stockOf(details),
    ]);
    const type = types.find(({ id }) => id === details.expenseTypeId);
    const text = summaryText(details, {
      typeName: type?.name ?? 'falta escolher',
      night,
      currentNight: current.businessDate,
      calendarDay: toBusinessDate(this.clock(), this.timeZone),
      stock,
      paidBefore,
    });
    return { text, buttons: summaryButtons(draft), list: null };
  }

  /** O último gasto do mesmo item, que sugere o tipo e o lugar. */
  lastLike(
    details: ExpenseDetails,
  ): ReturnType<ManualExpenseEntry['lastLike']> {
    const line = details.lines.find(({ supply }) => supply !== null);
    const supplyId = line?.supply?.id ?? null;
    return this.entry.lastLike({ supplyId, item: itemText(details) });
  }

  private async lastPlace(details: ExpenseDetails): Promise<string | null> {
    return placeOf((await this.lastLike(details))?.description ?? null);
  }

  /** Item já escolhido e em correção: a pessoa escreve o certo, sem lista. */
  private async optionsAt({ lines }: ExpenseDetails, index: number) {
    const line = lines[index];
    return line.settled ? [] : this.lines.optionsFor(line);
  }

  private async quantity(
    draft: ActionDraft,
    line: number,
  ): Promise<ActionReply> {
    const { supply } = draft.details.lines[line];
    if (!supply) return plainReply('Esse item não mexe no estoque.');
    return quantityQuestion(draft, await this.lines.supplyOf(supply.id));
  }
}
