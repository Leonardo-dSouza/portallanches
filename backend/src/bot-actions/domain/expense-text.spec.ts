import { detailsOf, lineOf } from '../bot-actions-fakes.fixture.js';
import { expenseDescription, itemText, placeOf } from './expense-text.js';

describe('expenseDescription', () => {
  it.each([
    [{}, 'Gelo · Mercado Exemplo'],
    [{ place: null }, 'Gelo'],
    [
      { discount: '5.00', amount: '35.00' },
      'Gelo · Mercado Exemplo · desconto R$ 5,00 de R$ 35,00',
    ],
    [
      {
        discount: '5.00',
        amount: '30.00',
        amountIs: 'paid' as const,
        place: null,
      },
      'Gelo · desconto R$ 5,00 de R$ 35,00',
    ],
  ])('%o', (change, expected) => {
    expect(expenseDescription(detailsOf(change))).toBe(expected);
  });

  it('cabe nos 200 caracteres do gasto, com tudo no limite', () => {
    const description = expenseDescription(
      detailsOf({
        lines: [lineOf({ typed: 'x'.repeat(300) })],
        place: 'y'.repeat(300),
        amount: '99999999.99',
        discount: '99999999.98',
      }),
    );
    expect(description.length).toBeLessThanOrEqual(200);
    expect(placeOf(description)).toBe('y'.repeat(60));
  });

  it('o separador dentro do nome não confunde a leitura do lugar', () => {
    const details = detailsOf({ lines: [lineOf({ typed: 'gelo · seco' })] });
    expect(itemText(details)).toBe('Gelo - seco');
    expect(placeOf(expenseDescription(details))).toBe('Mercado Exemplo');
  });
});

describe('placeOf', () => {
  it.each([
    [
      'Gelo · Mercado Exemplo · desconto R$ 5,00 de R$ 35,00',
      'Mercado Exemplo',
    ],
    ['Gelo · desconto R$ 5,00 de R$ 35,00', null],
    ['compra do mercado', null],
    ['', null],
    [null, null],
  ])('%s', (description, place) => {
    expect(placeOf(description)).toBe(place);
  });
});
