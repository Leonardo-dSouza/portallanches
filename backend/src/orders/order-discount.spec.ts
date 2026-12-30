import { applyDiscounts, type DiscountRequest } from './order-discount.js';
import { flattenEntries } from './order-item-tree.js';
import { orderAmount, type OrderEntry } from './order-pricing.js';

const entry = (
  productId: number,
  productName: string,
  quantity: number,
  unitPrice: string,
  over: Partial<OrderEntry> = {},
): OrderEntry => ({
  productId,
  productName,
  menuNumber: null,
  categoryName: 'Bebidas',
  quantity,
  unitPrice,
  unitCmv: '5.00',
  cmvComplete: true,
  removals: [],
  note: null,
  choice: null,
  addons: [],
  ...over,
});

const ACAI = entry(60, 'Açaí 500ml', 1, '22.00');
const BEER = entry(61, 'Heineken', 6, '12.00');
const GIFT: DiscountRequest = { kind: 'GIFT', value: null };
const COST: DiscountRequest = { kind: 'COST', value: '5.49' };
const TEN: DiscountRequest = { kind: 'PERCENT', value: '10.00' };

const amountOf = (items: OrderEntry[], fee = '0.00') =>
  orderAmount(flattenEntries(items), fee);

function given(requests: DiscountRequest[], order?: DiscountRequest) {
  return applyDiscounts({
    entries: [ACAI, BEER],
    requests,
    order,
    reason: undefined,
    deliveryFee: '0.00',
  });
}

describe('applyDiscounts: pedido novo', () => {
  it('sem desconto, as linhas ficam como estavam', () => {
    const result = given([undefined, null]);
    expect(result).toEqual({ items: [ACAI, BEER] });
  });

  it('açaí de brinde e Heineken a preço de custo no mesmo pedido', () => {
    const { items, discount } = given([GIFT, COST]);
    expect(items.map((item) => item.lineDiscount)).toEqual([
      { kind: 'GIFT', amount: '22.00' },
      { kind: 'COST', amount: '39.06' },
    ]);
    expect(discount).toEqual({ total: '61.06', own: null, reason: null });
    expect(amountOf(items)).toBe('32.94');
  });

  it('o desconto do pedido vem por último, sobre o que sobrou dos itens', () => {
    const { items, discount } = given([GIFT, undefined], TEN);
    expect(discount?.own).toEqual({ kind: 'PERCENT', amount: '7.20' });
    expect(items.map((item) => item.discount)).toEqual(['22.00', '7.20']);
    expect(amountOf(items)).toBe('64.80');
  });

  it('fechar por R$ no pedido é o total com a taxa', () => {
    const { items } = applyDiscounts({
      entries: [ACAI, BEER],
      requests: [undefined, undefined],
      order: { kind: 'CLOSE_AT', value: '90.00' },
      reason: 'cliente antigo',
      deliveryFee: '5.00',
    });
    expect(amountOf(items, '5.00')).toBe('90.00');
  });

  it('o desconto do item inclui o pão e os adicionais dele', () => {
    const { choice: _choice, addons: _addons, note: _note, ...line } = ACAI;
    const burger = entry(9, 'X Salada', 1, '20.00', {
      choice: { ...line, productId: 5, unitPrice: '3.00' },
      addons: [{ ...line, productId: 33, unitPrice: '7.00' }],
    });
    const { items } = applyDiscounts({
      entries: [burger],
      requests: [{ kind: 'CLOSE_AT', value: '15.00' }],
      order: undefined,
      reason: undefined,
      deliveryFee: '0.00',
    });
    expect(items[0].lineDiscount?.amount).toBe('15.00');
    expect(items[0].discount).toBe('10.00');
    expect(items[0].choice?.discount).toBe('1.50');
    expect(items[0].addons[0].discount).toBe('3.50');
  });

  it('o CMV e o preço normal não mudam', () => {
    const { items } = given([GIFT, undefined]);
    expect(items[0]).toMatchObject({ unitPrice: '22.00', unitCmv: '5.00' });
  });
});

describe('applyDiscounts: edição', () => {
  const saved = given([GIFT, COST], TEN);
  const edit = (
    entries: OrderEntry[],
    requests: DiscountRequest[],
    order?: DiscountRequest,
  ) =>
    applyDiscounts({
      entries,
      requests,
      order,
      reason: undefined,
      deliveryFee: '0.00',
      before: saved,
    });

  it('sem mandar nada, mantém tudo', () => {
    expect(edit([ACAI, BEER], [undefined, undefined])).toEqual(saved);
  });

  it('tirar o do item não mexe no outro item', () => {
    const { items } = edit([ACAI, BEER], [null, undefined]);
    expect(items[0].lineDiscount).toBeUndefined();
    expect(items[1].lineDiscount).toEqual({ kind: 'COST', amount: '39.06' });
  });

  it('tirar o do pedido não mexe nos itens', () => {
    const { items, discount } = edit(
      [ACAI, BEER],
      [undefined, undefined],
      null,
    );
    expect(discount).toEqual({ total: '61.06', own: null, reason: null });
    expect(items.map((i) => i.discount)).toEqual(['22.00', '39.06']);
  });

  it('diminuir a quantidade diminui na proporção; aumentar não aumenta', () => {
    const three = edit(
      [ACAI, { ...BEER, quantity: 3 }],
      [undefined, undefined],
    );
    const nine = edit([ACAI, { ...BEER, quantity: 9 }], [undefined, undefined]);
    expect(three.items[1].lineDiscount?.amount).toBe('19.53');
    expect(nine.items[1].lineDiscount?.amount).toBe('39.06');
    expect(three.discount?.own?.amount).toBe('1.65');
    expect(nine.discount?.own?.amount).toBe('3.29');
  });

  it('item novo entra pelo preço cheio e a linha que saiu leva o desconto dela', () => {
    const coke = entry(65, 'Coca', 1, '8.00');
    const { items } = edit([coke, BEER], [undefined, undefined], null);
    expect(items[0].discount).toBeUndefined();
    expect(items[1].discount).toBe('39.06');
  });

  it('de duas linhas iguais, só uma leva o desconto salvo', () => {
    const { items } = edit([ACAI, ACAI], [undefined, undefined], null);
    expect(items.map((i) => i.discount)).toEqual(['22.00', undefined]);
  });

  it('mudar a observação não perde o desconto', () => {
    const noted = { ...ACAI, note: 'sem granola' };
    const { items } = edit([noted], [undefined], null);
    expect(items[0].lineDiscount?.kind).toBe('GIFT');
  });

  it('o motivo fica enquanto houver desconto', () => {
    const before = {
      ...saved,
      discount: { ...saved.discount!, reason: 'amigo' },
    };
    const base = {
      entries: [ACAI],
      deliveryFee: '0.00',
      reason: undefined,
      before,
    };
    const kept = applyDiscounts({
      ...base,
      requests: [undefined],
      order: null,
    });
    const none = applyDiscounts({ ...base, requests: [null], order: null });
    expect(kept.discount?.reason).toBe('amigo');
    expect(none.discount).toBeUndefined();
  });
});
