import type { ItemDiscount } from '../../expenses/expenses.api.js';
import type { NfceInvoice } from '../../nfce/nfce-invoice.js';

/** O que já foi escolhido para a nota em conversa. */
export interface DraftChoices {
  outsidePositions: number[];
  itemDiscounts: ItemDiscount[];
  /** Itens que a pessoa tirou do estoque. */
  excludedStock: number[];
  /** Nulo: mercado novo, ainda sem tipo escolhido. */
  expenseTypeId: number | null;
  description: string;
  /** Noite do gasto, fixada na leitura: passar da meia-noite não muda o dia calado. */
  businessDate: string;
}

/** Nota lida, à espera da confirmação. */
export interface InvoiceDraft {
  id: number;
  userId: number;
  invoice: NfceInvoice;
  choices: DraftChoices;
  version: number;
}
