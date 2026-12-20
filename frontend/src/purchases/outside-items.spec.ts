import type { InvoiceItem } from '../api/invoice-types';
import {
  COUPON_DISCOUNTS,
  COUPON_ITEMS,
  COUPON_NOTE_DISCOUNT,
} from '../test-support/invoice-fixture';
import {
  businessAmountOf,
  calculateInvoiceSplit,
  derivedBusinessDiscount,
  discountTagText,
  itemsWithDiscounts,
  marksWithItemDiscounts,
  savedItemDiscounts,
  type ItemDiscount,
  missingDiscountCents,
  spreadGroupDiscount,
  outsideDiscountToSend,
  outsideMarksOf,
  savedOutsidePositions,
  toggledPositions,
} from './outside-items';

const item = (
  position: number,
  total: string,
  outsideBusiness?: boolean,
): InvoiceItem => ({
  position,
  code: String(position),
  description: `Item ${position}`,
  quantity: '1',
  unit: 'UN',
  unitPrice: total,
  total,
  outsideBusiness,
});

const ITEMS = [item(1, '24.83'), item(2, '4.89', true), item(3, '4.89')];

describe('calculateInvoiceSplit (exemplo real, 2026-11-08)', () => {
  const REAL = {
    amountDueCents: 4314,
    outsideGrossCents: 2856,
    discountCents: 719,
  };

  it('ponta 1: desconto da lanchonete zero joga todo o desconto para o item de fora', () => {
    expect(
      calculateInvoiceSplit({ ...REAL, businessDiscountCents: 0 }),
    ).toEqual({
      outsideNetCents: 2137,
      businessCents: 2177,
    });
  });

  it('ponta 2: desconto da lanchonete inteiro mantém o comportamento de hoje', () => {
    expect(
      calculateInvoiceSplit({ ...REAL, businessDiscountCents: 719 }),
    ).toEqual({
      outsideNetCents: 2856,
      businessCents: 1458,
    });
  });

  it('valor no meio: desconto da lanchonete de R$ 3,00 divide o desconto', () => {
    expect(
      calculateInvoiceSplit({ ...REAL, businessDiscountCents: 300 }),
    ).toEqual({
      outsideNetCents: 2437,
      businessCents: 1877,
    });
  });
});

describe('itens fora da lanchonete', () => {
  it('soma as linhas marcadas em centavos e divide o desconto', () => {
    expect(outsideMarksOf({ items: ITEMS, positions: [2, 3] })).toEqual({
      positions: [2, 3],
      cents: 978,
      grossCents: 978,
      businessDiscount: '0.00',
      itemDiscounts: [],
    });
    expect(outsideMarksOf({ items: ITEMS, positions: [] }).cents).toBe(0);
  });

  it('no exemplo real com desconto 7.19 e desconto da lanchonete 0.00 calcula fora líquido', () => {
    const realItems = [item(1, '28.56'), item(2, '21.77')];
    const marks = outsideMarksOf({
      items: realItems,
      positions: [1],
      discount: '7.19',
      businessDiscount: '0.00',
      amountDue: '43.14',
    });
    expect(marks).toEqual({
      positions: [1],
      cents: 2137,
      grossCents: 2856,
      businessDiscount: '0.00',
      itemDiscounts: [],
    });
    expect(businessAmountOf('43.14', marks.cents)).toBe('21.77');
  });

  it('lê as marcas da nota gravada (a da prévia vem sem)', () => {
    expect(savedOutsidePositions(ITEMS)).toEqual([2]);
    expect(savedOutsidePositions([item(1, '1.00')])).toEqual([]);
  });

  it('marca e desmarca mantendo a ordem da nota', () => {
    expect(toggledPositions([2, 9], [5])).toEqual([2, 5, 9]);
    expect(toggledPositions([2, 5, 9], [5])).toEqual([2, 9]);
    expect(toggledPositions([2], [5, 6])).toEqual([2, 5, 6]);
    expect(toggledPositions([2, 5, 6], [5, 6])).toEqual([2]);
  });

  it('a parte da lanchonete é o "a pagar" menos os itens de fora', () => {
    expect(businessAmountOf('447.26', 1467)).toBe('432.59');
    expect(businessAmountOf('5.00', 900)).toBe('0.00');
  });
});

describe('outsideDiscountToSend', () => {
  it('sem desconto na nota ou sem item de fora, não manda desconto', () => {
    expect(
      outsideDiscountToSend([3], { invoice: '0.00', typed: '1.00' }),
    ).toBeUndefined();
    expect(outsideDiscountToSend([3], { typed: null })).toBeUndefined();
    expect(
      outsideDiscountToSend([], { invoice: '2.00', typed: '1.00' }),
    ).toBeUndefined();
  });

  it('vale o digitado, senão o gravado, senão o da nota inteira', () => {
    expect(
      outsideDiscountToSend([3], {
        invoice: '2.00',
        typed: '0.50',
        initial: '1.00',
      }),
    ).toBe('0.50');
    expect(
      outsideDiscountToSend([3], {
        invoice: '2.00',
        typed: null,
        initial: '1.00',
      }),
    ).toBe('1.00');
    expect(outsideDiscountToSend([3], { invoice: '2.00', typed: null })).toBe(
      '2.00',
    );
  });
});

// Espelho de `derivedBusinessDiscount` do backend (2026-12-19), com os mesmos casos do cupom.
describe('desconto da lanchonete pelos descontos dos itens', () => {
  const onlyAt = (positions: number[]): ItemDiscount[] =>
    COUPON_DISCOUNTS.filter((d) => positions.includes(d.position));
  const ONLY_FIRST_THREE = onlyAt([1, 2, 4]);
  const derived = (discounts: ItemDiscount[], positions: number[]) =>
    derivedBusinessDiscount(
      COUPON_ITEMS,
      positions,
      discounts,
      COUPON_NOTE_DISCOUNT,
    );

  it('sem item de fora, a lanchonete fica com o desconto inteiro', () => {
    expect(derived(COUPON_DISCOUNTS, [])).toBe('9.36');
  });

  it('granola de fora sem desconto nela não muda nada', () => {
    expect(derived(COUPON_DISCOUNTS, [3])).toBe('9.36');
  });

  it('o que ninguém digitou vai para os itens de fora', () => {
    expect(derived(onlyAt([1, 2]), [3])).toBe('4.56');
  });

  it('sobra sem dono fica na lanchonete', () => {
    expect(derived(ONLY_FIRST_THREE, [])).toBe('9.36');
  });

  it('sobra de 2,40 cabe nos 36,60 da cerveja de fora', () => {
    expect(derived(ONLY_FIRST_THREE, [7])).toBe('6.96');
  });

  it('item de fora de 1,00: só 1,00 da sobra cabe nele', () => {
    const items = [
      ...COUPON_ITEMS,
      { ...COUPON_ITEMS[2], position: 9, total: '1.00', unitPrice: '1.00' },
    ];
    expect(derivedBusinessDiscount(items, [9], ONLY_FIRST_THREE, '9.36')).toBe(
      '8.36',
    );
  });

  it('falta digitar: o derivado menos os descontos dos itens da lanchonete', () => {
    const missing = (discounts: ItemDiscount[], positions: number[]) =>
      missingDiscountCents(
        COUPON_ITEMS,
        positions,
        discounts,
        COUPON_NOTE_DISCOUNT,
      );
    expect(missing(ONLY_FIRST_THREE, [])).toBe(240);
    expect(missing(ONLY_FIRST_THREE, [7])).toBe(0);
    expect(missing(COUPON_DISCOUNTS, [])).toBe(0);
  });
});

describe('spreadGroupDiscount', () => {
  it('reparte pelo total de cada linha, em centavos, o resto na última', () => {
    expect(
      spreadGroupDiscount(
        [
          { position: 1, total: '10.00' },
          { position: 2, total: '20.00' },
        ],
        '1.00',
      ),
    ).toEqual([
      { position: 1, discount: '0.33' },
      { position: 2, discount: '0.67' },
    ]);
  });

  it('linha única leva o desconto inteiro', () => {
    expect(
      spreadGroupDiscount([{ position: 4, total: '23.88' }], '2.40'),
    ).toEqual([{ position: 4, discount: '2.40' }]);
  });

  it('linhas de total zero: tudo na última, sem dividir por zero', () => {
    expect(
      spreadGroupDiscount(
        [
          { position: 1, total: '0.00' },
          { position: 2, total: '0.00' },
        ],
        '0.50',
      ),
    ).toEqual([
      { position: 1, discount: '0.00' },
      { position: 2, discount: '0.50' },
    ]);
  });
});

describe('discountTagText', () => {
  it('desconto do item e a fatia do total, com vírgula', () => {
    expect(discountTagText('2.16', '42.90')).toBe('desconto − 2,16 (5,03%)');
    expect(discountTagText('2.40', '13.74')).toBe('desconto − 2,40 (17,47%)');
  });
});

describe('marcas com os descontos dos itens (2026-12-19)', () => {
  it('outsideMarksOf leva os descontos dados; sem eles, lista vazia', () => {
    const discounts = [{ position: 1, discount: '1.00' }];
    expect(
      outsideMarksOf({ items: ITEMS, positions: [2], itemDiscounts: discounts })
        .itemDiscounts,
    ).toEqual(discounts);
    expect(
      outsideMarksOf({ items: ITEMS, positions: [2] }).itemDiscounts,
    ).toEqual([]);
  });

  it('itemsWithDiscounts troca o desconto de cada item pelo da lista (fora dela, 0)', () => {
    const items = itemsWithDiscounts(COUPON_ITEMS, [
      { position: 3, discount: '1.00' },
    ]);
    expect(items.map((item) => item.discount)).toEqual([
      '0.00',
      '0.00',
      '1.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
      '0.00',
    ]);
  });
});

describe('savedItemDiscounts', () => {
  it('os descontos gravados nos itens, só os maiores que zero', () => {
    expect(savedItemDiscounts(COUPON_ITEMS)).toEqual(COUPON_DISCOUNTS);
  });

  it('a prévia da SEFAZ vem sem desconto: nenhum', () => {
    expect(savedItemDiscounts(ITEMS)).toEqual([]);
  });
});

describe('marksWithItemDiscounts', () => {
  it('marcas com o desconto da lanchonete calculado dos descontos dos itens', () => {
    const invoice = {
      items: COUPON_ITEMS,
      discount: COUPON_NOTE_DISCOUNT,
      amountDue: '254.68',
    };
    expect(marksWithItemDiscounts(invoice, [3], COUPON_DISCOUNTS)).toEqual({
      positions: [3],
      cents: 2590,
      grossCents: 2590,
      businessDiscount: '9.36',
      itemDiscounts: COUPON_DISCOUNTS,
    });
  });
});
