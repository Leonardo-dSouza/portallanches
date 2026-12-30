import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { choicesOf, sampleInvoice } from '../invoice-chat-fakes.fixture.js';
import {
  applyCommand,
  stockPositionsOf,
  type DraftChoices,
  type DraftEdit,
} from './draft-choices.js';

const TODAY = '2026-12-23';
const TYPES = [{ id: 7 }, { id: 3 }];

const applied = (
  command: DraftEdit,
  start: Partial<DraftChoices> = {},
  today = TODAY,
): DraftChoices =>
  applyCommand(
    { invoice: sampleInvoice(), choices: choicesOf(start) },
    command,
    { today, types: TYPES },
  );

describe('applyCommand: itens de fora', () => {
  it('marca somando aos já marcados, em ordem e sem repetir', () => {
    const { outsidePositions } = applied(
      { kind: 'outside', positions: [1, 2] },
      { outsidePositions: [2] },
    );
    expect(outsidePositions).toEqual([1, 2]);
  });

  it('desmarca', () => {
    const { outsidePositions } = applied(
      { kind: 'inside', positions: [2] },
      { outsidePositions: [1, 2] },
    );
    expect(outsidePositions).toEqual([1]);
  });

  it('a nota inteira de fora é recusada', () => {
    expect(() => applied({ kind: 'outside', positions: [1, 2, 3] })).toThrow(
      UnprocessableEntityException,
    );
  });

  it.each([
    { kind: 'outside', positions: [9] },
    { kind: 'inside', positions: [0] },
    { kind: 'withoutStock', positions: [9] },
    { kind: 'withStock', positions: [9] },
    { kind: 'discount', position: 9, amount: '1.00' },
  ] satisfies DraftEdit[])('item que não existe: 400 (%j)', (command) => {
    expect(() => applied(command)).toThrow(
      /Item [09] não existe na nota \(itens 1 a 3\)/,
    );
  });
});

describe('applyCommand: desconto', () => {
  it('põe, troca e tira o desconto do item', () => {
    const put = applied({ kind: 'discount', position: 2, amount: '5.00' });
    expect(put.itemDiscounts).toEqual([{ position: 2, discount: '5.00' }]);
    const changed = applied(
      { kind: 'discount', position: 2, amount: '1.00' },
      put,
    );
    expect(changed.itemDiscounts).toEqual([{ position: 2, discount: '1.00' }]);
    const removed = applied(
      { kind: 'discount', position: 2, amount: '0.00' },
      put,
    );
    expect(removed.itemDiscounts).toEqual([]);
  });

  it.each([
    ['maior que o item', 2, '41.89', /recebido 41\.89, esperado até 41\.88/],
    ['soma maior que a nota', 1, '5.63', /recebido 5\.63, esperado até 5\.62/],
  ])('%s: 400', (_case, position, amount, message) => {
    const command = { kind: 'discount', position, amount } as const;
    expect(() => applied(command)).toThrow(BadRequestException);
    expect(() => applied(command)).toThrow(message);
  });
});

describe('applyCommand: tipo', () => {
  it('escolhe pelo número na lista', () => {
    expect(applied({ kind: 'type', choice: 1 }).expenseTypeId).toBe(7);
  });

  it.each([0, 3])('número %i fora da lista: 400', (choice) => {
    expect(() => applied({ kind: 'type', choice })).toThrow(
      `recebido ${choice}, esperado de 1 a 2`,
    );
  });
});

describe('applyCommand: estoque', () => {
  it('sem número vale para todos os itens', () => {
    const none = applied({ kind: 'withoutStock', positions: 'all' });
    expect(none.excludedStock).toEqual([1, 2, 3]);
    const all = applied({ kind: 'withStock', positions: 'all' }, none);
    expect(all.excludedStock).toEqual([]);
  });

  it('com número, só o item', () => {
    const one = applied({ kind: 'withoutStock', positions: [2] });
    expect(one.excludedStock).toEqual([2]);
    const back = applied({ kind: 'withStock', positions: [2] }, one);
    expect(back.excludedStock).toEqual([]);
  });

  it('entram os candidatos que a pessoa não tirou', () => {
    const candidates = [{ position: 1 }, { position: 2 }];
    expect(
      stockPositionsOf(choicesOf({ excludedStock: [2] }), candidates),
    ).toEqual([1]);
  });
});

describe('applyCommand: noite', () => {
  it.each([
    [22, 12, TODAY, '2026-12-22'],
    [23, 12, TODAY, '2026-12-23'],
    [24, 12, TODAY, '2025-12-24'],
    [31, 12, '2027-01-02', '2026-12-31'],
    [29, 2, '2029-01-10', '2028-02-29'],
  ])('dia %i/%i em %s é %s', (day, month, today, expected) => {
    const choices = applied({ kind: 'date', day, month }, {}, today);
    expect(choices.businessDate).toBe(expected);
  });

  it.each([
    [31, 2],
    [0, 5],
    [10, 13],
  ])('dia %i/%i não existe: 400', (day, month) => {
    expect(() => applied({ kind: 'date', day, month })).toThrow(
      BadRequestException,
    );
  });
});
