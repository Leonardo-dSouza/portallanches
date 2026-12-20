import { formatPaidAmount, paidUnitPriceOf } from './paid-price';

// Espelho do backend (`backend/src/purchases/paid-price.spec.ts`): mesmos casos, mesmas respostas.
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

describe('formatPaidAmount', () => {
  it('tira os zeros que sobram das 4 casas, mas fica com 2', () => {
    expect(formatPaidAmount('6.7900')).toBe('6,79');
    expect(formatPaidAmount('19.4994')).toBe('19,4994');
    expect(formatPaidAmount('0.0000')).toBe('0,00');
  });

  it('valor de 2 casas ou menos sai como o formatAmount', () => {
    expect(formatPaidAmount('7.15')).toBe('7,15');
    expect(formatPaidAmount('25.9')).toBe('25,90');
    expect(formatPaidAmount('1250')).toBe('1.250,00');
  });
});
