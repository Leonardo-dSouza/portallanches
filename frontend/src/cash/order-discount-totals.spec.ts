import { orderFixture } from '../test-support/order-fixture';
import {
  form,
  METHODS,
  TWO_X_SALADA,
} from '../test-support/order-form-fixtures';
import type { DraftDiscount } from './draft-discount';
import {
  discountProblem,
  draftTotals,
  isFreeOrder,
  NO_DISCOUNT,
  savedOrderDiscount,
  withFreePayment,
} from './order-discount-totals';
import type { DraftLine } from './order-lines';

const typed = (
  kind: DraftDiscount['kind'],
  value: string | null = null,
): DraftDiscount => ({ from: 'typed', kind, value });

const [SALADA] = TWO_X_SALADA;
const line = (fields: Partial<DraftLine>): DraftLine => ({
  ...SALADA,
  ...fields,
});
const ACAI = line({
  id: 1,
  name: 'Açaí 300ml',
  unitPrice: '22.00',
  quantity: 1,
  discount: typed('GIFT'),
});
const BEERS = line({
  id: 2,
  name: 'Heineken',
  unitPrice: '12.00',
  quantity: 6,
  discount: typed('COST', '5.49'),
});
const onOrder = (order: DraftDiscount) => ({ ...NO_DISCOUNT, order });

describe('draftTotals', () => {
  it('açaí de brinde e Heineken a custo no mesmo pedido', () => {
    expect(draftTotals(form({}), [ACAI, BEERS])).toEqual({
      itemsCents: 9400,
      discountCents: 6106,
      feeCents: 0,
      totalCents: 3294,
    });
  });

  it('o do pedido todo é calculado por último, sobre o que sobrou', () => {
    const values = form({ discount: onOrder(typed('PERCENT', '10.00')) });
    expect(draftTotals(values, [ACAI, BEERS]).totalCents).toBe(2965);
  });

  it('"Fechar por" na entrega é o total com a taxa', () => {
    const values = form({
      type: 'DELIVERY',
      fee: '5,00',
      discount: onOrder(typed('CLOSE_AT', '35.00')),
    });
    const totals = draftTotals(values, [BEERS]);
    expect(totals).toMatchObject({ feeCents: 500, totalCents: 3500 });
  });
});

describe('discountProblem', () => {
  it('a comanda encolheu e o "Fechar por" não é mais desconto', () => {
    const values = form({ discount: onOrder(typed('CLOSE_AT', '50.00')) });
    expect(discountProblem(values, TWO_X_SALADA)).toMatch(
      /todo o pedido não diminui mais o preço \(R\$ 35,60\)/,
    );
  });

  it('diz qual item; sem desconto, null', () => {
    const closed = line({ discount: typed('CLOSE_AT', '40.00') });
    expect(discountProblem(form({}), [closed])).toMatch(/"X Salada"/);
    expect(discountProblem(form({}), TWO_X_SALADA)).toBeNull();
  });
});

describe('pedido de R$ 0,00', () => {
  it('vai em Dinheiro e limpa o que não cabe', () => {
    const values = form({ paymentMethodId: '2', prepaid: true });
    expect(isFreeOrder(values, [ACAI])).toBe(true);
    expect(withFreePayment(values, [ACAI], METHODS)).toMatchObject({
      paymentMethodId: '1',
      prepaid: false,
    });
  });

  it('com algo a pagar, ou sem desconto, fica como o caixa escolheu', () => {
    const values = form({ paymentMethodId: '2' });
    expect(withFreePayment(values, [ACAI, BEERS], METHODS)).toBe(values);
    const free = line({ unitPrice: '0.00' });
    expect(withFreePayment(values, [free], METHODS)).toBe(values);
  });
});

describe('savedOrderDiscount', () => {
  it('congela o do pedido todo sobre o que os itens somavam', () => {
    const order = orderFixture({
      items: [
        {
          productId: 1,
          productName: 'X Salada',
          menuNumber: 9,
          categoryName: 'Tradicional',
          quantity: 2,
          unitPrice: '17.80',
          note: null,
          choice: null,
          addons: [],
          removals: [],
        },
      ],
      discount: {
        total: '5.60',
        own: { kind: 'CLOSE_AT', amount: '5.60' },
        reason: null,
      },
    });
    expect(savedOrderDiscount(order)).toMatchObject({
      order: { from: 'saved', kind: 'CLOSE_AT', amount: '5.60', base: 3560 },
      saved: true,
      reason: '',
    });
    expect(savedOrderDiscount(orderFixture())).toBeUndefined();
  });
});
