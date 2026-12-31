import { isAnswer } from './short-answer.js';

describe('isAnswer', () => {
  it.each(['Água com gás 500ml', '12', 'Mercado Exemplo, desconto 5', 'ontem'])(
    'é resposta: %s',
    (text) => expect(isAnswer(text)).toBe(true),
  );

  it.each([
    'quanto vendi hoje?',
    'vendas de hoje',
    'https://exemplo.com/nota',
    '1 '.repeat(44),
    'uma\nduas',
    'x'.repeat(201),
    '  ',
  ])('não é resposta: %s', (text) => expect(isAnswer(text)).toBe(false));
});
