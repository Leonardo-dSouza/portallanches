import { BadRequestException } from '@nestjs/common';
import { parseItemDiscount, parseOrderDiscount } from './discount-input.js';
import { parseOrderInput } from './order-input.js';

const item = (raw: unknown) => parseItemDiscount(raw, 'items[0].discount');

describe('parseItemDiscount', () => {
  it('distingue ausente (mantém), null (tira) e a escolha', () => {
    expect(item(undefined)).toEqual({});
    expect(item(null)).toEqual({ discount: null });
    expect(item({ kind: 'COST', value: 5.49 })).toEqual({
      discount: { kind: 'COST', value: '5.49' },
    });
    expect(item({ kind: 'GIFT' })).toEqual({
      discount: { kind: 'GIFT', value: null },
    });
  });

  it.each([
    { kind: 'FREE' },
    { kind: 'PERCENT', value: 101 },
    { kind: 'PERCENT', value: 0 },
    { kind: 'CLOSE_AT' },
    { kind: 'GIFT', value: 3 },
    'GIFT',
  ])('recusa %j', (raw) => {
    expect(() => item(raw)).toThrow(BadRequestException);
  });
});

describe('parseOrderDiscount', () => {
  it('preço de custo não existe no pedido todo', () => {
    const cost = { discount: { kind: 'COST', value: '5.00' } };
    expect(() => parseOrderDiscount(cost)).toThrow(/discount\.kind/);
  });

  it('motivo em branco vira null; sem os campos, nada', () => {
    expect(parseOrderDiscount({ discountReason: '  ' })).toEqual({
      discountReason: null,
    });
    expect(parseOrderDiscount({})).toEqual({});
  });
});

describe('parseOrderInput com desconto', () => {
  it('lê o do item e o do pedido', () => {
    const input = parseOrderInput({
      items: [{ productId: 9, quantity: 1, discount: { kind: 'GIFT' } }],
      type: 'COUNTER',
      paymentMethodId: 1,
      discount: { kind: 'PERCENT', value: 10 },
      discountReason: 'cliente antigo',
    });
    expect(input.items[0].discount).toEqual({ kind: 'GIFT', value: null });
    expect(input.discount).toEqual({ kind: 'PERCENT', value: '10.00' });
    expect(input.discountReason).toBe('cliente antigo');
  });

  it('adicional não leva desconto próprio', () => {
    const addons = [{ productId: 33, quantity: 1, discount: null }];
    const body = {
      items: [{ productId: 9, quantity: 1, addons }],
      type: 'COUNTER',
      paymentMethodId: 1,
    };
    expect(() => parseOrderInput(body)).toThrow(/nem desconto/);
  });
});
