import { describe, expect, it } from 'vitest';
import {
  paidLotUnitCost,
  paidPricesOfLine,
  paidUnitPriceOf,
} from './paid-price.js';

describe('paidUnitPriceOf', () => {
  it('abate o desconto do item dividido pela quantidade, com 4 casas', () => {
    expect(paidUnitPriceOf('7.15', '6', '2.16')).toBe('6.7900');
    expect(paidUnitPriceOf('2.29', '6', '2.40')).toBe('1.8900');
    expect(paidUnitPriceOf('1.99', '12', '2.40')).toBe('1.7900');
  });

  it('item vendido por kg arredonda meio sobe na 4ª casa, sem float', () => {
    expect(paidUnitPriceOf('19.9', '1.248', '0.50')).toBe('19.4994');
  });

  it('sem desconto devolve o unitário como veio (mesma string)', () => {
    expect(paidUnitPriceOf('25.9', '1', '0.00')).toBe('25.9');
    expect(paidUnitPriceOf('25.9', '1', '0')).toBe('25.9');
  });

  it('desconto do item inteiro dá unitário zero', () => {
    expect(paidUnitPriceOf('2.50', '2', '5.00')).toBe('0.0000');
  });

  it('rejeita quantidade zero com o valor recebido', () => {
    expect(() => paidUnitPriceOf('2.50', '0', '1.00')).toThrow(
      'Quantidade do item 0 inválida: esperado maior que zero',
    );
  });
});

describe('paidLotUnitCost', () => {
  it('reparte o total pago da linha pela quantidade do lote', () => {
    expect(paidLotUnitCost('43.09', '1', '36')).toBe('1.1969');
    expect(paidLotUnitCost('6.7900', '6', '6')).toBe('6.7900');
  });

  it('rejeita lote com quantidade zero', () => {
    expect(() => paidLotUnitCost('6.79', '6', '0')).toThrow(
      'Quantidade do lote 0 inválida: esperado maior que zero',
    );
  });
});

describe('paidPricesOfLine', () => {
  const dec = (value: string) => ({ toString: () => value });

  it('passa a linha do banco para texto com o unitário pago', () => {
    expect(
      paidPricesOfLine({
        quantity: dec('6'),
        unitPrice: dec('7.15'),
        discount: dec('2.16'),
      }),
    ).toEqual({ quantity: '6', unitPrice: '7.15', paidUnitPrice: '6.7900' });
  });

  it('sem desconto o pago é o próprio unitário', () => {
    expect(
      paidPricesOfLine({
        quantity: dec('1'),
        unitPrice: dec('25.9'),
        discount: dec('0'),
      }).paidUnitPrice,
    ).toBe('25.9');
  });
});
