import { readFreeAnswer } from './free-answer.js';
import type { MissingField } from './missing.js';

const ALL: MissingField[] = ['amount', 'item', 'quantity', 'place'];
const NO_COUNT: MissingField[] = ['amount', 'item', 'place'];

describe('readFreeAnswer', () => {
  it.each([
    [
      '69 reais, de 2L e no Mercado Exemplo',
      ['69.00'],
      ['2L'],
      'Mercado Exemplo',
    ],
    ['no Pão e Cia, 2L, R$ 69,90', ['69.90'], ['2L'], 'Pão e Cia'],
    ['foi 1.234,50 no atacado', ['1234.50'], [], 'atacado'],
    ['69 no total no débito', ['69.00'], [], null],
    ['de 600 ml', [], ['600 ml'], null],
    ['na de 2L', [], ['2L'], null],
  ])('%s', (text, amounts, sizes, place) => {
    expect(readFreeAnswer(text, NO_COUNT)).toMatchObject({
      amounts,
      sizes,
      place,
      problems: [],
    });
  });

  it.each([
    ['2 fardos por 69', '2 fardos'],
    ['6 de 2L, 69 reais', '6'],
    ['foram 12, custou 69', '12'],
    ['69 reais, seis', '6'],
    ['69,00 e 6', null],
  ])('quantidade: %s', (text, quantity) => {
    const answer = readFreeAnswer(text, ALL);
    expect(answer.quantity).toBe(quantity);
    if (quantity) expect(answer.amounts).toEqual(['69.00']);
  });

  it.each([
    ['12', 'Não sei se 12 é'],
    ['12 e 6', 'Não sei qual número'],
    ['12 reais cada', 'total que foi pago'],
  ])('duas leituras não são adivinhadas: %s', (text, problem) => {
    const answer = readFreeAnswer(text, ALL);
    expect(answer).toMatchObject({ amounts: [], quantity: null });
    expect(answer.problems.join()).toContain(problem);
  });

  it('desconto, dia e "paguei" saem do texto', () => {
    expect(
      readFreeAnswer('paguei 69 com 5 de desconto ontem', NO_COUNT),
    ).toMatchObject({
      amounts: ['69.00'],
      discount: '5.00',
      day: { nightsAgo: 1 },
      isPaid: true,
      words: [],
    });
  });
});
