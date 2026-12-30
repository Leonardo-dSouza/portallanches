import { form, TWO_X_SALADA } from '../../test-support/order-form-fixtures';
import type { DraftDiscount } from '../draft-discount';
import {
  costHint,
  discountTargets,
  previewDiscount,
  typedChoice,
} from './discount-choice';

const GIFT: DraftDiscount = { from: 'typed', kind: 'GIFT', value: null };
const [SALADA] = TWO_X_SALADA;
const CLICKS = [
  { ...SALADA, quantity: 1 },
  { ...SALADA, id: 2, quantity: 1 },
  {
    ...SALADA,
    id: 3,
    name: 'Açaí',
    productId: 7,
    unitPrice: '22.00',
    quantity: 1,
  },
];

describe('discountTargets', () => {
  it('o pedido todo e os itens já juntos, cada um com o seu desconto', () => {
    const lines = [CLICKS[0], CLICKS[1], { ...CLICKS[2], discount: GIFT }];
    expect(
      discountTargets(form({}), lines).map((t) => [
        t.name,
        t.grossCents,
        t.discountCents,
      ]),
    ).toEqual([
      ['Pedido todo', 3560, 0],
      ['2× X Salada', 3560, 0],
      ['1× Açaí', 2200, 2200],
    ]);
  });
});

describe('typedChoice', () => {
  it.each([
    [null, '', 'empty'],
    ['PERCENT', ' ', 'empty'],
    ['PERCENT', '10', 'ready'],
    ['PERCENT', '101', 'problem'],
    ['COST', 'abc', 'problem'],
    ['CLOSE_AT', '0', 'problem'],
    ['GIFT', '', 'ready'],
  ] as const)('%s "%s" → %s', (kind, text, status) => {
    expect(typedChoice(kind, text).status).toBe(status);
  });
});

describe('previewDiscount', () => {
  const values = form({});
  const [order, salada] = discountTargets(values, CLICKS);

  it('mostra o total como ficaria, sem mexer na comanda', () => {
    const preview = previewDiscount(values, CLICKS, salada, GIFT);
    expect(preview.totals.totalCents).toBe(2200);
    expect(preview.target.discountCents).toBe(3560);
    expect(preview.problem).toBeNull();
  });

  it('custo maior que a venda não é desconto', () => {
    const cost: DraftDiscount = { from: 'typed', kind: 'COST', value: '18.00' };
    const { problem } = previewDiscount(values, CLICKS, salada, cost);
    expect(problem).toBe('Isso não é um desconto: o valor sem ele é R$ 35,60');
  });

  it('"Fechar por" do pedido compara com a taxa junto', () => {
    const delivery = form({ type: 'DELIVERY', fee: '5,00' });
    const close: DraftDiscount = {
      from: 'typed',
      kind: 'CLOSE_AT',
      value: '70.00',
    };
    const { problem } = previewDiscount(delivery, CLICKS, order, close);
    expect(problem).toMatch(/R\$ 62,60$/);
  });
});

describe('costHint', () => {
  it('diz a data da compra, ou que não há compra', () => {
    const cost = {
      productId: 7,
      unitCost: '5.49',
      purchasedAt: '2026-09-18T14:00:00.000Z',
    };
    expect(costHint(cost)).toBe(
      'Último valor pago: R$ 5,49 na compra de 18/09',
    );
    expect(costHint(undefined)).toMatch(/^Sem compra registrada/);
  });
});
