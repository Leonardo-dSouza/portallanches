import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseExpenseItemsInput } from './expense-items-input.js';

describe('parseExpenseItemsInput', () => {
  it('aceita itens com e sem embalagem, validade, entrada no estoque e valor', () => {
    expect(
      parseExpenseItemsInput([
        {
          supplyId: 10,
          typedAmount: 48,
          enterStock: true,
          expiresOn: '2026-12-10',
          amount: '69.60',
        },
        {
          supplyId: 12,
          typedAmount: '3',
          packageName: 'caixa',
          enterStock: false,
        },
      ]),
    ).toEqual([
      {
        supplyId: 10,
        typedAmount: '48',
        packageName: null,
        expiresOn: '2026-12-10',
        enterStock: true,
        amount: '69.60',
      },
      {
        supplyId: 12,
        typedAmount: '3',
        packageName: 'caixa',
        expiresOn: null,
        enterStock: false,
        amount: null,
      },
    ]);
  });

  it('rejeita mais de 50 itens e campos inválidos com o caminho da linha', () => {
    const fiftyOne = Array.from({ length: 51 }, () => ({
      supplyId: 10,
      typedAmount: 1,
      enterStock: false,
    }));
    expect(() => parseExpenseItemsInput(fiftyOne)).toThrow(
      new BadRequestException(
        'Campo "items" inválido: recebido lista com 51 itens, esperado lista com 0 a 50 itens',
      ),
    );
    expect(() =>
      parseExpenseItemsInput([{ supplyId: 10, typedAmount: 0 }]),
    ).toThrow(/items\[0\]\.typedAmount/);
    expect(() =>
      parseExpenseItemsInput([
        { supplyId: 10, typedAmount: 1, expiresOn: '10/12/2026' },
      ]),
    ).toThrow(/10\/12\/2026/);
    expect(() =>
      parseExpenseItemsInput([
        { supplyId: 10, typedAmount: 1, enterStock: 'sim' },
      ]),
    ).toThrow(/items\[0\]\.enterStock/);
    expect(() =>
      parseExpenseItemsInput([{ supplyId: 10, typedAmount: 1, amount: 0 }]),
    ).toThrow(/items\[0\]\.amount/);
  });
});
