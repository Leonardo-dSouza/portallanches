import { centsToMoney, formatMoney, moneyToCents } from '../api/money';
import type {
  ExpensePurchaseRow,
  PurchaseInvoiceRow,
} from '../api/purchase-types';
import { formatDayLabel } from '../history/date-keys';
import {
  documentNumberLabel,
  formatDocumentDate,
  formatIssuedAt,
} from './invoice-format';
import { matchesSearch } from './price-change';

export type PurchaseSourceFilter = 'all' | 'invoice' | 'expense';

export type PurchaseListRow =
  | {
      kind: 'invoice';
      key: string;
      businessDate: string;
      sortTime: string;
      invoice: PurchaseInvoiceRow;
    }
  | {
      kind: 'expense';
      key: string;
      businessDate: string;
      sortTime: string;
      expense: ExpensePurchaseRow;
    };

export const PURCHASE_FILTERS: readonly {
  id: PurchaseSourceFilter;
  label: string;
}[] = [
  { id: 'all', label: 'Todas' },
  { id: 'invoice', label: 'Notas' },
  { id: 'expense', label: 'Sem nota' },
];

function invoiceListRow(invoice: PurchaseInvoiceRow): PurchaseListRow {
  return {
    kind: 'invoice',
    key: `invoice-${invoice.id}`,
    businessDate: invoice.businessDate,
    sortTime: invoice.issuedAt,
    invoice,
  };
}

function expenseListRow(expense: ExpensePurchaseRow): PurchaseListRow {
  return {
    kind: 'expense',
    key: `expense-${expense.expenseId}`,
    businessDate: expense.businessDate,
    sortTime: expense.createdAt,
    expense,
  };
}

/**
 * Junta notas fiscais e gastos com itens em linhas únicas ordenadas por noite desc e
 * horário desc.
 *
 * @example mergePurchaseListRows(invoices, expenses).map((r) => r.key)
 */
export function mergePurchaseListRows(
  invoices: PurchaseInvoiceRow[],
  expenses: ExpensePurchaseRow[],
): PurchaseListRow[] {
  const merged: PurchaseListRow[] = [
    ...invoices.map(invoiceListRow),
    ...expenses.map(expenseListRow),
  ];
  return merged.sort(
    (a, b) =>
      b.businessDate.localeCompare(a.businessDate) ||
      b.sortTime.localeCompare(a.sortTime),
  );
}

/** O cupom sem nota fiscal (2026-12-31) tem itens como a nota, mas conta em "Sem nota". */
const sourceOf = (
  row: PurchaseListRow,
): Exclude<PurchaseSourceFilter, 'all'> =>
  row.kind === 'invoice' && row.invoice.number !== null ? 'invoice' : 'expense';

/**
 * Conta quantas compras existem em cada filtro (Todas, Notas, Sem nota).
 *
 * @example purchaseFilterCounts(rows) // { all: 3, invoice: 1, expense: 2 }
 */
export function purchaseFilterCounts(
  rows: PurchaseListRow[],
): Record<PurchaseSourceFilter, number> {
  const invoice = rows.filter((r) => sourceOf(r) === 'invoice').length;
  return { all: rows.length, invoice, expense: rows.length - invoice };
}

/** Filtra a lista pelo chip escolhido (Todas / Notas / Sem nota). */
export function filterPurchaseRows(
  rows: PurchaseListRow[],
  filter: PurchaseSourceFilter,
): PurchaseListRow[] {
  if (filter === 'all') return rows;
  return rows.filter((row) => sourceOf(row) === filter);
}

/** Busca por mercado/conta, número da nota ou data (vale para notas e gastos). */
export function purchaseRowMatches(
  query: string,
  row: PurchaseListRow,
): boolean {
  if (row.kind === 'invoice') {
    const inv = row.invoice;
    return matchesSearch(
      query,
      inv.vendorName,
      documentNumberLabel(inv.number),
      formatDocumentDate(inv),
      formatDayLabel(inv.businessDate),
    );
  }
  const exp = row.expense;
  return matchesSearch(
    query,
    exp.vendorLabel,
    formatIssuedAt(exp.createdAt),
    formatDayLabel(exp.businessDate),
  );
}

/** Valor da compra em reais (gasto lançado na nota ou valor do gasto sem nota). */
export function purchaseRowAmount(row: PurchaseListRow): string {
  return row.kind === 'invoice'
    ? row.invoice.expenseAmount
    : row.expense.amount;
}

/** Soma dos valores das linhas exibidas, já formatada em reais. */
export function sumPurchaseRows(rows: PurchaseListRow[]): string {
  const cents = rows.reduce(
    (sum, row) => sum + moneyToCents(purchaseRowAmount(row)),
    0,
  );
  return formatMoney(centsToMoney(cents));
}
