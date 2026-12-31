import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceEntrySummary,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import { changeLines } from './domain/change-lines.js';
import { buttonsOf } from './domain/chat-replies.js';
import {
  stockPositionsOf,
  type DraftChoices,
  type InvoiceDraft,
} from './domain/draft-choices.js';
import { infoText, noteText } from './domain/invoice-summary.js';
import { linkedLines } from './domain/link-questions.js';
import { linkableItems } from './domain/link-steps.js';
import type { InvoiceReply } from './invoice-chat.api.js';

/** Mostra a nota em conversa: a lista de itens e as informações com os botões. */
@Injectable()
export class InvoiceViewService {
  constructor(
    @Inject(INVOICE_EXPENSE_ENTRY) private readonly entry: InvoiceExpenseEntry,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
  ) {}

  /**
   * As duas mensagens de uma nota que a pessoa ainda não viu.
   *
   * @example (await view.withItems(user, draft)).note // '*Exemplo · 18/10 · 3 itens*…'
   */
  async withItems(
    user: SessionUser,
    draft: InvoiceDraft,
  ): Promise<InvoiceReply> {
    const [note, reply] = await Promise.all([
      this.itemsOf(draft),
      this.summaryOf(user, draft),
    ]);
    return { ...reply, note };
  }

  /**
   * @example await view.itemsOf(draft) // '*Exemplo · 18/10 · 3 itens*…'
   */
  async itemsOf(draft: InvoiceDraft): Promise<string> {
    const { invoice, choices } = draft;
    return noteText(draft, await this.entry.summarize(invoice, choices));
  }

  /**
   * Só as informações, com os botões; depois de uma correção, começa pelo que mudou.
   *
   * @example (await view.summaryOf(user, saved, before)).text // 'Item 2: fora da lanchonete\n\n*Total: …'
   */
  async summaryOf(
    user: SessionUser,
    draft: InvoiceDraft,
    before?: DraftChoices,
  ): Promise<InvoiceReply> {
    const { choices } = draft;
    return this.withInfo(user, draft, ({ stockCandidates }, typeName) => {
      const stockPositions = stockPositionsOf(choices, stockCandidates);
      return before
        ? changeLines(before, choices, { typeName, stockPositions })
        : [];
    });
  }

  /**
   * O resumo depois das perguntas de ligação: começa pelo que ficou decidido em cada item respondido.
   *
   * @example (await view.linkedSummary(user, saved, [3])).text // 'Item 3: Gelo, entram 2 un\n\n*Total: …'
   */
  linkedSummary(
    user: SessionUser,
    draft: InvoiceDraft,
    done: readonly number[],
  ): Promise<InvoiceReply> {
    return this.withInfo(user, draft, (summary) =>
      linkedLines(draft, done, summary),
    );
  }

  /**
   * Os itens que o bot oferece para ligar, na ordem das perguntas.
   *
   * @example await view.linkablePositions(draft) // [3, 2]
   */
  async linkablePositions(draft: InvoiceDraft): Promise<number[]> {
    const { invoice, choices } = draft;
    const summary = await this.entry.summarize(invoice, choices);
    const items = linkableItems(draft, summary.unlinkedPositions);
    return items.map(({ position }) => position);
  }

  private async withInfo(
    user: SessionUser,
    draft: InvoiceDraft,
    changesOf: (
      summary: InvoiceEntrySummary,
      typeName: string | null,
    ) => string[],
  ): Promise<InvoiceReply> {
    const { invoice, choices } = draft;
    const [summary, types, today] = await Promise.all([
      this.entry.summarize(invoice, choices),
      this.entry.activeTypes(),
      this.today(user),
    ]);
    const type = types.find(({ id }) => id === choices.expenseTypeId);
    const typeName = type?.name ?? null;
    const changes = changesOf(summary, typeName);
    const linkable = linkableItems(draft, summary.unlinkedPositions).length;
    return {
      text: infoText(draft, summary, { typeName, today }, changes),
      buttons: buttonsOf(draft, linkable),
    };
  }

  /**
   * A noite de hoje pela regra do sistema, sem criar o fechamento.
   *
   * @example await view.today(user) // '2026-12-31'
   */
  async today(user: SessionUser): Promise<string> {
    return (await this.closings.getFor(user)).businessDate;
  }
}
