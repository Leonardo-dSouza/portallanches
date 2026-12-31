import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import { savedText } from './domain/chat-replies.js';
import { stockPositionsOf, type InvoiceDraft } from './domain/draft-choices.js';
import {
  INVOICE_DRAFTS,
  type InvoiceDraftRepository,
} from './persistence/invoice-draft-repository.js';

/** Grava a nota já reservada: o gasto e o fim do rascunho são a mesma transação (2026-12-31). */
@Injectable()
export class SaveInvoiceService {
  constructor(
    @Inject(INVOICE_EXPENSE_ENTRY) private readonly entry: InvoiceExpenseEntry,
    @Inject(INVOICE_DRAFTS) private readonly drafts: InvoiceDraftRepository,
  ) {}

  /**
   * Se falhar, a nota volta a abrir, a não ser que já esteja em outro gasto.
   *
   * @example await saver.save(user, draft, 3) // 'Gasto #152 gravado: R$ 370,50. Estoque: Bacon.'
   */
  async save(
    user: SessionUser,
    draft: InvoiceDraft,
    expenseTypeId: number,
  ): Promise<string> {
    try {
      return await this.record(user, draft, expenseTypeId);
    } catch (error) {
      const usedElsewhere = await this.useOf(draft.invoice.accessKey);
      if (usedElsewhere === null) {
        await this.drafts.release(draft.id);
        throw error;
      }
      await this.drafts.remove(draft.id);
      return usedElsewhere;
    }
  }

  private async record(
    user: SessionUser,
    { id: draftId, invoice, choices }: InvoiceDraft,
    expenseTypeId: number,
  ): Promise<string> {
    const { description, businessDate } = choices;
    const { businessAmount: amount, stockCandidates } =
      await this.entry.summarize(invoice, choices);
    const stockPositions = stockPositionsOf(choices, stockCandidates);
    const expense = await this.entry.create(
      user,
      {
        invoice,
        expenseTypeId,
        description,
        amount,
        choices,
        stockPositions,
        businessDate,
      },
      (tx) => this.drafts.finishIn(tx, draftId),
    );
    const entered = stockCandidates.filter(({ position }) =>
      stockPositions.includes(position),
    );
    return savedText(
      expense,
      entered.map(({ supplyName }) => supplyName),
    );
  }

  /** O aviso de que a nota já está num gasto; nulo se está livre. */
  private async useOf(accessKey: string): Promise<string | null> {
    try {
      await this.entry.assertUnused(accessKey);
      return null;
    } catch (error) {
      return error instanceof ConflictException ? error.message : null;
    }
  }
}
