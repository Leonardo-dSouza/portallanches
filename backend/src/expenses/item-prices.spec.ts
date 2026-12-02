import { describe, expect, it } from 'vitest';
import { fillItemAmounts, priceReviewOf } from './item-prices.js';

describe('fillItemAmounts', () => {
  it('calcula os valores da nota do padeiro usando o último preço de cada insumo', () => {
    const lastUnitPrice = new Map<number, string>([
      [10, '1.45'],
      [11, '1.44'],
      [12, '11.00'],
    ]);
    const amounts = fillItemAmounts(
      [
        { supplyId: 10, quantity: '48', amount: null },
        { supplyId: 11, quantity: '40', amount: null },
        { supplyId: 12, quantity: '3', amount: null },
      ],
      16020,
      lastUnitPrice,
    );
    expect(amounts).toEqual(['69.60', '57.60', '33.00']);
  });

  it('com 1 item sem valor explícito usa o total do gasto seja qual for o último preço', () => {
    const lastUnitPrice = new Map<number, string>([[10, '1.45']]);
    expect(
      fillItemAmounts(
        [{ supplyId: 10, quantity: '48', amount: null }],
        16020,
        lastUnitPrice,
      ),
    ).toEqual(['160.20']);
  });

  it('devolve null na linha cujo insumo não tem preço conhecido', () => {
    const lastUnitPrice = new Map<number, string>([[10, '1.45']]);
    expect(
      fillItemAmounts(
        [
          { supplyId: 10, quantity: '48', amount: null },
          { supplyId: 99, quantity: '2', amount: null },
        ],
        8000,
        lastUnitPrice,
      ),
    ).toEqual(['69.60', null]);
  });

  it('valor dado pelo admin vence o último preço conhecido e o total único', () => {
    const lastUnitPrice = new Map<number, string>([
      [10, '1.45'],
      [11, '1.44'],
    ]);
    expect(
      fillItemAmounts(
        [
          { supplyId: 10, quantity: '48', amount: '70.00' },
          { supplyId: 11, quantity: '40', amount: null },
        ],
        12760,
        lastUnitPrice,
      ),
    ).toEqual(['70.00', '57.60']);
    expect(
      fillItemAmounts(
        [{ supplyId: 10, quantity: '48', amount: '70.00' }],
        10000,
        lastUnitPrice,
      ),
    ).toEqual(['70.00']);
  });

  it('multiplica quantidades e preços decimais sem erro de ponto flutuante', () => {
    const lastUnitPrice = new Map<number, string>([[24, '4.1667']]);
    expect(
      fillItemAmounts(
        [
          { supplyId: 24, quantity: '6', amount: null },
          { supplyId: 25, quantity: '1', amount: '10.00' },
        ],
        3500,
        lastUnitPrice,
      ),
    ).toEqual(['25.00', '10.00']);
  });
});

describe('priceReviewOf', () => {
  it('false sem itens ou quando a soma bate com o gasto', () => {
    expect(priceReviewOf([], 12000)).toBe(false);
    expect(priceReviewOf(['69.60', '57.60', '33.00'], 16020)).toBe(false);
  });

  it('true quando algum item está sem preço ou a soma diverge do gasto', () => {
    expect(priceReviewOf(['69.60', null], 16020)).toBe(true);
    expect(priceReviewOf(['69.60', '57.60', '33.00'], 16500)).toBe(true);
  });
});
