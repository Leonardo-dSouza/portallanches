import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InvoiceView } from '../api/invoice-types';
import type { OutsideMarks } from './outside-items';
import { useInvoiceDiscount } from './use-invoice-discount';
import type { OutsideMarking } from './use-outside-toggle';

// Nota com desconto de R$ 1,80: o bacon (R$ 24,83) e um chiclete (R$ 0,50).
const INVOICE: InvoiceView = {
  accessKey: '35261100000000000000650010000959971000000000',
  vendorName: 'Exemplo',
  legalName: 'EXEMPLO COMERCIO LTDA',
  issuerCnpj: '00000000000191',
  number: 95997,
  series: 404,
  issuedAt: '2026-09-22T20:14:11.000Z',
  itemsTotal: '25.33',
  discount: '1.80',
  amountDue: '23.53',
  paymentLabel: 'Outros',
  expenseAmount: null,
  items: [
    {
      position: 1,
      code: '1',
      description: 'BACON',
      quantity: '1',
      unit: 'UN',
      unitPrice: '24.83',
      total: '24.83',
    },
    {
      position: 2,
      code: '2',
      description: 'CHICLETE',
      quantity: '1',
      unit: 'UN',
      unitPrice: '0.50',
      total: '0.50',
    },
  ],
};

/** Quem marca os itens de fora: guarda as marcas recebidas e o último aviso. */
class FakeMarking implements OutsideMarking {
  positions: number[] | null = [1];
  businessDiscount: string | null = null;
  received: OutsideMarks[] = [];
  problems: (string | null)[] = [];
  onChange = (marks: OutsideMarks) => {
    this.received.push(marks);
  };
  onProblemChange = (problem: string | null) => {
    this.problems.push(problem);
  };
}

function renderDiscount(positions: number[], marking?: OutsideMarking) {
  return renderHook(
    ({ current }) => useInvoiceDiscount(INVOICE, current, marking),
    { initialProps: { current: positions } },
  );
}

describe('useInvoiceDiscount', () => {
  it('nota só para ler: sem campo, com o desconto da nota', () => {
    const { result } = renderDiscount([1]);
    expect(result.current.showDiscountField).toBe(false);
    expect(result.current.businessDiscount).toBe('1.80');
  });

  it('valor na faixa vai às marcas; fora dela, avisa e trava quem marca', () => {
    const marking = new FakeMarking();
    const { result } = renderDiscount([1], marking);
    expect(result.current.showDiscountField).toBe(true);
    expect(result.current.typedDiscount).toBe('1,80');

    act(() => result.current.onDiscountChange('1,00'));
    expect(marking.received.at(-1)?.businessDiscount).toBe('1.00');

    act(() => result.current.onDiscountChange('5,00'));
    expect(result.current.typedDiscount).toBe('5,00');
    expect(result.current.problem).toMatch(/^O desconto deve ficar entre/);
    expect(marking.problems.at(-1)).toBe(result.current.problem);
    expect(marking.received).toHaveLength(1);
  });

  it('mudar as marcas volta o campo ao desconto e apaga o aviso', () => {
    const marking = new FakeMarking();
    const { result, rerender } = renderDiscount([1], marking);
    act(() => result.current.onDiscountChange('x'));
    expect(result.current.problem).toBe('Valor inválido para o desconto');

    rerender({ current: [] });
    expect(result.current.typedDiscount).toBe('1,80');
    expect(result.current.problem).toBeNull();
    expect(result.current.showDiscountField).toBe(false);
  });
});
