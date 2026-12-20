import { act, renderHook } from '@testing-library/react';
import { COUPON_ITEMS } from '../test-support/invoice-fixture';
import type { OutsideMarks } from './outside-items';
import { useOutsideToggle, type OutsideMarking } from './use-outside-toggle';

/** Quem marca: guarda as marcas recebidas. */
class FakeToggleMarking implements OutsideMarking {
  positions: number[] | null = null;
  itemDiscounts = null;
  received: OutsideMarks[] = [];
  onChange = (marks: OutsideMarks) => {
    this.received.push(marks);
  };
}

const MONEY = { discount: '9.36', amountDue: '254.68' };

describe('useOutsideToggle com desconto por item (2026-12-19)', () => {
  it('marcar Fora zera o desconto do item e refaz o desconto da lanchonete', () => {
    const marking = new FakeToggleMarking();
    const discounts = [
      { position: 2, discount: '2.16' },
      { position: 3, discount: '1.00' },
    ];
    const { result } = renderHook(() =>
      useOutsideToggle(COUPON_ITEMS, [], marking, MONEY, discounts),
    );

    act(() => result.current.onToggle?.([3]));

    expect(marking.received.at(-1)).toMatchObject({
      positions: [3],
      itemDiscounts: [{ position: 2, discount: '2.16' }],
      businessDiscount: '2.16',
    });
  });

  it('a nota inteira de fora avisa e não muda as marcas', () => {
    const marking = new FakeToggleMarking();
    const everyOther = COUPON_ITEMS.slice(1).map((item) => item.position);
    const { result } = renderHook(() =>
      useOutsideToggle(COUPON_ITEMS, everyOther, marking, MONEY, []),
    );

    act(() => result.current.onToggle?.([1]));

    expect(result.current.problem).toMatch(/A nota inteira não pode ficar/);
    expect(marking.received).toEqual([]);
  });

  it('nota só para ler: sem a caixinha', () => {
    const { result } = renderHook(() =>
      useOutsideToggle(COUPON_ITEMS, [], undefined, MONEY, []),
    );
    expect(result.current.onToggle).toBeUndefined();
  });
});
