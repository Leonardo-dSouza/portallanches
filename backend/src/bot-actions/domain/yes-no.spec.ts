import { yesOrNo } from './yes-no.js';

describe('yesOrNo', () => {
  it.each([
    ['sim', 'yes'],
    ['Pode, sim!', 'yes'],
    ['ok', 'yes'],
    ['isso aí', 'yes'],
    ['sim, pode gravar e adicionar no estoque', 'yes'],
    ['não', 'no'],
    ['nao', 'no'],
    ['ainda não', null],
    ['não, está errado', 'no'],
    ['simples', null],
    ['pode ser', null],
    ['sim, mas foi 70', null],
    ['ok, quanto vendi?', null],
    ['', null],
  ])('"%s"', (text, expected) => {
    expect(yesOrNo(text)).toBe(expected);
  });
});
