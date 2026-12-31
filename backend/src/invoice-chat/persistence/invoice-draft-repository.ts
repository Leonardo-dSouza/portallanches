import type { Prisma } from '../../generated/prisma/client.js';
import type { PurchaseDocument } from '../../nfce/nfce-invoice.js';
import type { DraftChoices, InvoiceDraft } from '../domain/draft-choices.js';

export const INVOICE_DRAFTS = Symbol('INVOICE_DRAFTS');

export interface InvoiceDraftRepository {
  add(
    userId: number,
    invoice: PurchaseDocument,
    choices: DraftChoices,
  ): Promise<'added' | 'already_open'>;
  /** A nota aberta mais antiga: a que está em conversa. */
  current(userId: number): Promise<InvoiceDraft | null>;
  openCount(userId: number): Promise<number>;
  /** Grava as escolhas e sobe a versão; 409 se a nota mudou desde que foi lida. */
  saveChoices(
    draft: InvoiceDraft,
    choices: DraftChoices,
  ): Promise<InvoiceDraft>;
  /** Reserva a nota para gravar, só se estiver aberta e nessa versão. Falso = outro chegou antes. */
  claim(id: number, version: number): Promise<boolean>;
  release(id: number): Promise<void>;
  remove(id: number): Promise<void>;
  /** Encerra a nota reservada na transação do gasto; lança, e o gasto se desfaz, se ela não estiver reservada. */
  finishIn(tx: Prisma.TransactionClient, id: number): Promise<void>;
  /** Na subida do servidor: o que caiu no meio da gravação volta a abrir. */
  releaseAll(): Promise<void>;
  deleteIdleSince(before: Date): Promise<number>;
}
