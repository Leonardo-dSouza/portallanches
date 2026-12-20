import { act, renderHook } from '@testing-library/react';
import type { InvoiceView } from '../api/invoice-types';
import { couponInvoiceView } from '../test-support/invoice-fixture';
import { groupInvoiceItems } from './invoice-item-groups';
import type { ItemDiscount, OutsideMarks } from './outside-items';
import { useItemDiscounts } from './use-item-discounts';
import type { OutsideMarking } from './use-outside-toggle';

/** Quem marca: posições e descontos dados, guarda as marcas recebidas. */
class FakeDiscountMarking implements OutsideMarking {
  received: OutsideMarks[] = [];
  positions: number[] | null;
  itemDiscounts: ItemDiscount[] | null;
  constructor(
    positions: number[] | null = null,
    itemDiscounts: ItemDiscount[] | null = null,
  ) {
    this.positions = positions;
    this.itemDiscounts = itemDiscounts;
  }
  onChange = (marks: OutsideMarks) => {
    this.received.push(marks);
  };
}

const groupsOf = (invoice: InvoiceView) =>
  groupInvoiceItems(invoice.items, new Set());

describe('useItemDiscounts', () => {
  it('nota gravada: os campos começam com os descontos gravados', () => {
    const invoice = couponInvoiceView(true);
    const { result } = renderHook(() =>
      useItemDiscounts(invoice, new FakeDiscountMarking()),
    );
    const [, coca, granola] = groupsOf(invoice);

    expect(result.current.typedFor(coca)).toBe('2,16');
    expect(result.current.typedFor(granola)).toBe('');
    expect(result.current.itemDiscounts).toHaveLength(4);
    expect(result.current.missingCents).toBe(0);
  });

  it('desconto digitado no grupo é repartido entre as linhas da nota', () => {
    const invoice: InvoiceView = {
      ...couponInvoiceView(),
      discount: '1.00',
      items: [
        {
          ...couponInvoiceView().items[0],
          total: '10.00',
          unitPrice: '10.00',
          quantity: '1',
        },
        {
          ...couponInvoiceView().items[0],
          position: 2,
          total: '20.00',
          unitPrice: '10.00',
          quantity: '2',
        },
        couponInvoiceView().items[2],
      ],
    };
    const marking = new FakeDiscountMarking();
    const { result } = renderHook(() => useItemDiscounts(invoice, marking));
    const lines = { ...groupsOf(invoice)[0], positions: [1, 2] };

    act(() => result.current.onType(lines, '1,00'));

    expect(marking.received.at(-1)?.itemDiscounts).toEqual([
      { position: 1, discount: '0.33' },
      { position: 2, discount: '0.67' },
    ]);
  });

  it('texto inválido avisa no campo e não muda as marcas', () => {
    const invoice = couponInvoiceView();
    const marking = new FakeDiscountMarking();
    const { result } = renderHook(() => useItemDiscounts(invoice, marking));
    const [, coca] = groupsOf(invoice);

    act(() => result.current.onType(coca, '2,1x'));

    expect(result.current.problemFor(coca)).toBe(
      'Valor inválido para o desconto',
    );
    expect(marking.received).toEqual([]);
  });

  it('só para ler: o desconto da lanchonete é o gravado, não o calculado', () => {
    const invoice = { ...couponInvoiceView(true), businessDiscount: '5.00' };
    const { result } = renderHook(() => useItemDiscounts(invoice, undefined));

    expect(result.current.businessDiscount).toBe('5.00');
  });

  it('depois de mexer, o desconto da lanchonete é o calculado dos itens', () => {
    const invoice = { ...couponInvoiceView(true), businessDiscount: '5.00' };
    const marking = new FakeDiscountMarking(
      [3],
      [{ position: 1, discount: '2.40' }],
    );
    const { result } = renderHook(() => useItemDiscounts(invoice, marking));

    expect(result.current.businessDiscount).toBe('2.40');
    expect(result.current.missingCents).toBe(0);
  });
});
