import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InvoiceStockCandidate } from '../api/invoice-types';
import { useInvoiceStockChoices } from './use-invoice-stock-choices';

const candidate = (
  position: number,
  supplyName: string,
): InvoiceStockCandidate => ({
  position,
  supplyId: position,
  supplyName,
  countUnit: 'un',
  quantity: '6',
});

const PAO = candidate(1, 'Pão de Hambúrguer');
const COCA = candidate(2, 'Coca Cola 2L');

describe('useInvoiceStockChoices', () => {
  it('caixa ao vivo: nota lida marca todos e a seleção leva todos ao estoque', () => {
    const { result } = renderHook(() => useInvoiceStockChoices(true));
    act(() => result.current.startWith([PAO, COCA]));

    const selection = result.current.selectionOf([PAO, COCA]);

    expect(selection.invoiceStock).toEqual([
      { position: 1, expiresOn: null },
      { position: 2, expiresOn: null },
    ]);
    expect(selection.confirmEntries).toHaveLength(2);
  });

  it('caixa atrasado: nada marcado não manda estoque nem pede confirmação', () => {
    const { result } = renderHook(() => useInvoiceStockChoices(false));
    act(() => result.current.startWith([PAO]));

    expect(result.current.selectionOf([PAO])).toEqual({ confirmEntries: [] });
  });

  it('marcar com validade leva a data; item sem marca vale o padrão', () => {
    const { result } = renderHook(() => useInvoiceStockChoices(false));
    act(() =>
      result.current.update(2, { checked: true, expiresOn: '2026-10-01' }),
    );

    expect(result.current.choices[2]).toEqual({
      checked: true,
      expiresOn: '2026-10-01',
    });
    expect(result.current.selectionOf([PAO, COCA]).invoiceStock).toEqual([
      { position: 2, expiresOn: '2026-10-01' },
    ]);
  });

  it('limpar volta ao padrão', () => {
    const { result } = renderHook(() => useInvoiceStockChoices(true));
    act(() => result.current.update(1, { checked: false }));
    act(() => result.current.clear());

    expect(result.current.choices).toEqual({});
  });
});
