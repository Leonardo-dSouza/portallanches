import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceEntrySummary,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import { savedText } from './domain/chat-replies.js';
import { stockPositionsOf, type InvoiceDraft } from './domain/draft-choices.js';
import type { Prisma } from '../generated/prisma/client.js';
import { linkableItems } from './domain/link-steps.js';
import { LinkItemsService } from './link-items.service.js';
import {
  INVOICE_DRAFTS,
  type InvoiceDraftRepository,
} from './persistence/invoice-draft-repository.js';

/** Itens que faltavam quando a pessoa confirmou com a pergunta da ligação aberta. */
const leftUnlinked = (
  draft: InvoiceDraft,
  { unlinkedPositions }: InvoiceEntrySummary,
): number =>
  draft.choices.linking ? linkableItems(draft, unlinkedPositions).length : 0;

/** Grava a nota já reservada: o gasto, as ligações e o fim do rascunho são a mesma transação (2026-12-31). */
@Injectable()
export class SaveInvoiceService {
  constructor(
    @Inject(INVOICE_EXPENSE_ENTRY) private readonly entry: InvoiceExpenseEntry,
    @Inject(INVOICE_DRAFTS) private readonly drafts: InvoiceDraftRepository,
    @Inject(LinkItemsService) private readonly links: LinkItemsService,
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
    draft: InvoiceDraft,
    expenseTypeId: number,
  ): Promise<string> {
    const { invoice, choices } = draft;
    const summary = await this.entry.summarize(invoice, choices);
    const { businessAmount: amount, stockCandidates } = summary;
    const stockPositions = stockPositionsOf(choices, stockCandidates);
    const { description, businessDate } = choices;
    const expense = await this.entry.create(
      user,
      {
        ...{ invoice, expenseTypeId, description, amount },
        ...{ choices, stockPositions, businessDate },
      },
      (tx) => this.finishIn(tx, draft),
    );
    const names = stockCandidates
      .filter(({ position }) => stockPositions.includes(position))
      .map(({ supplyName }) => supplyName);
    return savedText(expense, names, leftUnlinked(draft, summary));
  }

  private async finishIn(
    tx: Prisma.TransactionClient,
    draft: InvoiceDraft,
  ): Promise<void> {
    await this.links.saveIn(tx, draft);
    await this.drafts.finishIn(tx, draft.id);
  }

  /** O aviso de que a nota já está num gasto; nulo se está livre ou se é cupom, que não tem chave. */
  private async useOf(accessKey: string | null): Promise<string | null> {
    if (accessKey === null) return null;
    try {
      await this.entry.assertUnused(accessKey);
      return null;
    } catch (error) {
      return error instanceof ConflictException ? error.message : null;
    }
  }
}
