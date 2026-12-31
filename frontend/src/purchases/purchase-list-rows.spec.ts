import { describe, expect, it } from 'vitest';
import type {
  ExpensePurchaseRow,
  PurchaseInvoiceRow,
} from '../api/purchase-types';
import {
  filterPurchaseRows,
  mergePurchaseListRows,
  purchaseFilterCounts,
  purchaseRowMatches,
} from './purchase-list-rows';

const INVOICE_1: PurchaseInvoiceRow = {
  id: 1,
  expenseId: 10,
  vendorId: 1,
  vendorName: 'Spani',
  number: 95997,
  series: 1,
  issuedAt: '2026-11-14T19:34:00.000Z',
  itemCount: 10,
  outsideItemCount: 4,
  aboveBaseCount: 1,
  amountDue: '270.69',
  expenseAmount: '200.00',
  businessDate: '2026-11-14',
  stockEnteredAt: null,
  stockEnteredByName: null,
};

const EXPENSE_1: ExpensePurchaseRow = {
  expenseId: 20,
  businessDate: '2026-11-15',
  createdAt: '2026-11-15T20:00:00.000Z',
  vendorLabel: 'Pães e Cia',
  amount: '69.60',
  itemCount: 1,
  stockItemCount: 1,
  priceReview: false,
  items: [],
};

const EXPENSE_2: ExpensePurchaseRow = {
  expenseId: 21,
  businessDate: '2026-11-14',
  createdAt: '2026-11-14T22:00:00.000Z',
  vendorLabel: 'Hortifruti',
  amount: '40.00',
  itemCount: 2,
  stockItemCount: 0,
  priceReview: true,
  items: [],
};

describe('purchase-list-rows', () => {
  it('junta notas e gastos ordenados por noite desc e horário desc', () => {
    const rows = mergePurchaseListRows([INVOICE_1], [EXPENSE_2, EXPENSE_1]);
    expect(rows.map((r) => r.key)).toEqual([
      'expense-20',
      'expense-21',
      'invoice-1',
    ]);
  });

  it('filtra por Todas / Notas / Sem nota e devolve as contagens', () => {
    const rows = mergePurchaseListRows([INVOICE_1], [EXPENSE_1, EXPENSE_2]);
    expect(purchaseFilterCounts(rows)).toEqual({
      all: 3,
      invoice: 1,
      expense: 2,
    });
    expect(filterPurchaseRows(rows, 'invoice').map((r) => r.key)).toEqual([
      'invoice-1',
    ]);
    expect(filterPurchaseRows(rows, 'expense').map((r) => r.key)).toEqual([
      'expense-20',
      'expense-21',
    ]);
  });

  it('busca por mercado/conta, número da nota ou data vale para os dois', () => {
    const rows = mergePurchaseListRows([INVOICE_1], [EXPENSE_1, EXPENSE_2]);
    expect(
      rows.filter((r) => purchaseRowMatches('95997', r)).map((r) => r.key),
    ).toEqual(['invoice-1']);
    expect(
      rows.filter((r) => purchaseRowMatches('paes', r)).map((r) => r.key),
    ).toEqual(['expense-20']);
    expect(
      rows.filter((r) => purchaseRowMatches('14/11', r)).map((r) => r.key),
    ).toEqual(['expense-21', 'invoice-1']);
  });

  it('cupom sem nota fiscal conta em "Sem nota" e é achado por "cupom"', () => {
    const receipt = { ...INVOICE_1, id: 2, number: null, series: null };
    const rows = mergePurchaseListRows([INVOICE_1, receipt], [EXPENSE_1]);
    expect(purchaseFilterCounts(rows)).toEqual({
      all: 3,
      invoice: 1,
      expense: 2,
    });
    const keysOf = (shown: typeof rows) => shown.map(({ key }) => key);
    expect(keysOf(filterPurchaseRows(rows, 'invoice'))).toEqual(['invoice-1']);
    const found = rows.filter((row) => purchaseRowMatches('cupom', row));
    expect(keysOf(found)).toEqual(['invoice-2']);
  });
});
