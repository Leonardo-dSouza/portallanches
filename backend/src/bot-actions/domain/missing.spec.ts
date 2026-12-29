import { detailsOf, lineOf } from '../bot-actions-fakes.fixture.js';
import { missingText } from './missing-text.js';
import { missingOf } from './missing.js';

const COKE = { id: 1, name: 'Coca-Cola 2L' };
const NONE = { options: [], supply: null };

describe('missingOf', () => {
  it('nada falta: nulo', () => {
    expect(missingOf(detailsOf(), false)).toBeNull();
  });

  it('junta tudo, e o tipo só depois de saber o item', () => {
    const blank = { amount: null, placeSettled: false, expenseTypeId: null };
    const open = lineOf({ settled: false });
    expect(missingOf(detailsOf(blank), false)?.fields).toEqual([
      'amount',
      'place',
      'type',
    ]);
    expect(
      missingOf(detailsOf({ ...blank, lines: [open] }), false)?.fields,
    ).toEqual(['amount', 'item', 'quantity', 'place']);
  });

  it('com a cota acabando, o lugar não falta', () => {
    expect(missingOf(detailsOf({ placeSettled: false }), true)).toBeNull();
  });

  it('aponta a primeira linha com dúvida', () => {
    const lines = [lineOf(), lineOf({ supply: COKE })];
    expect(missingOf(detailsOf({ lines }), false)).toEqual({
      fields: ['amounts', 'quantity'],
      line: 1,
    });
  });
});

describe('missingText', () => {
  it('uma frase só com o que falta', () => {
    const details = detailsOf();
    expect(missingText(details, { fields: ['place'], line: 0 }, NONE)).toBe(
      'Em qual lugar?',
    );
    expect(
      missingText(details, { fields: ['amount', 'place'], line: 0 }, NONE),
    ).toBe('Quanto foi e em qual lugar?');
  });

  it('nada dito ainda: a pergunta com exemplo', () => {
    const missing = { fields: ['start', 'amount', 'place'] as const, line: 0 };
    const text = missingText(
      detailsOf(),
      { ...missing, fields: [...missing.fields] },
      NONE,
    );
    expect(text).toContain('Exemplo: gelo 20');
  });
});
