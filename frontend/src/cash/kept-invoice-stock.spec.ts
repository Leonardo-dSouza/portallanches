import { describe, expect, it } from 'vitest';
import type { ExpenseInvoiceSummary } from '../api/invoice-types';
import { canEnterKeptInvoice, stockCandidatesOf } from './kept-invoice-stock';

const SUMMARY: ExpenseInvoiceSummary = {
  id: 7,
  vendorName: 'Mercado Exemplo',
  issuedAt: '2026-09-22T20:00:00Z',
  itemCount: 2,
  outsideItemCount: 0,
  outsideTotal: '0.00',
  amountDue: '10.00',
  stockEnteredAt: null,
};
const CANDIDATES = [1, 2].map((position) => ({
  position,
  supplyId: position,
  supplyName: `Insumo ${position}`,
  quantity: '1',
  countUnit: 'un',
}));

describe('stockCandidatesOf', () => {
  it('nota mantida: vazia antes de buscar, sem os itens marcados como fora depois', () => {
    const kept = {
      kind: 'kept' as const,
      summary: SUMMARY,
      outside: {
        positions: [1],
        cents: 100,
        grossCents: 100,
        businessDiscount: '0.00',
        itemDiscounts: [],
      },
    };
    expect(stockCandidatesOf(kept, null)).toEqual([]);
    expect(stockCandidatesOf(kept, CANDIDATES).map((c) => c.position)).toEqual([
      2,
    ]);
  });

  it('sem nota não há candidato', () => {
    expect(stockCandidatesOf({ kind: 'none' }, CANDIDATES)).toEqual([]);
  });
});

describe('canEnterKeptInvoice', () => {
  it('só a nota mantida que ainda não entrou no estoque', () => {
    expect(
      canEnterKeptInvoice({ kind: 'kept', summary: SUMMARY, outside: null }),
    ).toBe(true);
    expect(
      canEnterKeptInvoice({
        kind: 'kept',
        summary: { ...SUMMARY, stockEnteredAt: '2026-09-22T23:41:00Z' },
        outside: null,
      }),
    ).toBe(false);
    expect(canEnterKeptInvoice({ kind: 'removed' })).toBe(false);
  });
});
