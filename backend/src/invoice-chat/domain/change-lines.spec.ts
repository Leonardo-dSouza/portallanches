import { choicesOf } from '../invoice-chat-fakes.fixture.js';
import { changeLines } from './change-lines.js';
import type { DraftChoices } from './draft-choices.js';

const linesOf = (
  before: Partial<DraftChoices>,
  after: Partial<DraftChoices>,
): string[] =>
  changeLines(choicesOf(before), choicesOf(after), {
    typeName: 'Gás',
    stockPositions: [1],
  });

const discounts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    position: index + 1,
    discount: '1.60',
  }));

describe('changeLines', () => {
  it.each<[string, Partial<DraftChoices>, Partial<DraftChoices>, string[]]>([
    [
      'desconto posto, trocado e tirado',
      {
        itemDiscounts: [
          { position: 1, discount: '2.00' },
          { position: 2, discount: '3.00' },
        ],
      },
      {
        itemDiscounts: [
          { position: 2, discount: '1.00' },
          { position: 11, discount: '1.60' },
        ],
      },
      [
        'Item 1: sem desconto',
        'Item 2: desconto de 1,00',
        'Item 11: desconto de 1,60',
      ],
    ],
    ['fora', {}, { outsidePositions: [4] }, ['Item 4: fora da lanchonete']],
    [
      'dentro',
      { outsidePositions: [3, 4, 5] },
      {},
      ['Itens 3, 4 e 5: da lanchonete'],
    ],
    [
      'fora do estoque',
      {},
      { excludedStock: [1, 2] },
      ['Itens 1 e 2: não entram no estoque'],
    ],
    [
      'de volta ao estoque, se tiver ligação',
      { excludedStock: [1, 2] },
      {},
      ['Item 1: entra no estoque', 'Item 2: sem controle de estoque'],
    ],
    ['tipo', {}, { expenseTypeId: 9 }, ['Tipo trocado para Gás']],
    ['noite', {}, { businessDate: '2026-12-22' }, ['Noite trocada para 22/12']],
    ['nada', {}, {}, ['Já estava assim, nada mudou']],
  ])('%s', (_case, before, after, expected) => {
    expect(linesOf(before, after)).toEqual(expected);
  });

  it('muitos descontos: corta para caber com os botões', () => {
    const lines = linesOf({}, { itemDiscounts: discounts(20) });
    expect(lines).toHaveLength(13);
    expect(lines.at(-1)).toBe('E mais 8 mudanças');
  });
});
