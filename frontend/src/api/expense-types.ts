import type {
  ExpenseInvoiceSummary,
  InvoiceStockChoice,
  ItemDiscount,
} from './invoice-types';
import type { Money } from './types';

/*
 * Gastos do caixa: o tipo, os itens digitados num gasto sem nota e o gasto (com ou sem nota).
 * Saíram de types.ts em 2026-12-02, que passou das 500 linhas com os itens.
 */

export interface ExpenseType {
  id: number;
  name: string;
  nameKey: string;
  active: boolean;
}

export interface ExpenseItemInput {
  supplyId: number;
  typedAmount: string;
  packageName: string | null;
  expiresOn: string | null;
  enterStock: boolean;
  amount?: Money | null;
}

export interface ExpenseItemRecord {
  id: number;
  position: number;
  supplyId: number;
  supplyName: string;
  countUnit: string;
  typedAmount: string;
  packageName: string | null;
  quantity: string;
  /** Só vem para o admin; ausente para o CAIXA. */
  amount?: Money | null;
  expiresOn: string | null;
  enterStock: boolean;
}

export interface Expense {
  id: number;
  expenseTypeId: number;
  description: string | null;
  amount: Money;
  invoice: ExpenseInvoiceSummary | null;
  items?: ExpenseItemRecord[];
  /** Só vem para o admin; true se algum item ficou sem preço ou a soma difere do gasto. */
  priceReview?: boolean;
  canceledAt?: string | null;
  canceledById?: number | null;
}

export interface ExpenseInput {
  expenseTypeId: number;
  description?: string;
  amount: Money;
  /** Nota fiscal: texto = ler e prender; null = tirar; ausente = manter. */
  invoiceCode?: string | null;
  /** HTML salvo da nota, junto de `invoiceCode`. */
  invoicePage?: string;
  /** Itens da nota fora da lanchonete (2026-10-25): lista = trocar; ausente = manter. */
  outsidePositions?: number[];
  /** Descontos digitados dos itens da nota (2026-12-19): lista = trocar todos; ausente = manter. */
  itemDiscounts?: ItemDiscount[];
  /** Itens digitados num gasto sem nota. */
  items?: ExpenseItemInput[];
  /** Itens da nota marcados para entrar no estoque ao salvar. */
  invoiceStock?: InvoiceStockChoice[];
}
