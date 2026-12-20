import { BadRequestException } from '@nestjs/common';
import {
  assertNoInvoiceDiscounts,
  parseItemDiscounts,
} from './item-discounts-input.js';

describe('parseItemDiscounts', () => {
  it('lê a lista de posição e desconto, normalizando o dinheiro', () => {
    expect(
      parseItemDiscounts(
        [
          { position: 2, discount: '2.16' },
          { position: 1, discount: 2.4 },
        ],
        'itemDiscounts',
      ),
    ).toEqual([
      { position: 2, discount: '2.16' },
      { position: 1, discount: '2.40' },
    ]);
  });

  it('lista vazia é válida (zera os descontos)', () => {
    expect(parseItemDiscounts([], 'itemDiscounts')).toEqual([]);
  });

  it('posição repetida é 400 com a posição', () => {
    const repeated = [
      { position: 3, discount: '1.00' },
      { position: 3, discount: '2.00' },
    ];
    expect(() => parseItemDiscounts(repeated, 'itemDiscounts')).toThrow(
      'Campo "itemDiscounts" com a posição 3 repetida: esperado cada item uma vez',
    );
  });

  it('desconto negativo é 400 com o campo e o recebido', () => {
    expect(() =>
      parseItemDiscounts([{ position: 1, discount: '-1' }], 'itemDiscounts'),
    ).toThrow(
      'Valor inválido em "itemDiscounts[0].discount": recebido "-1", esperado número não negativo com até 8 dígitos e 2 casas decimais (ex.: 25.50)',
    );
  });

  it('desconto com vírgula segue a regra do parseMoney (400)', () => {
    expect(() =>
      parseItemDiscounts([{ position: 1, discount: '2,16' }], 'itemDiscounts'),
    ).toThrow(BadRequestException);
  });

  it('posição que não é inteiro positivo é 400 com o campo', () => {
    expect(() =>
      parseItemDiscounts([{ position: 0, discount: '1.00' }], 'itemDiscounts'),
    ).toThrow('itemDiscounts[0].position');
  });

  it('item que não é objeto é 400', () => {
    expect(() => parseItemDiscounts(['2.16'], 'itemDiscounts')).toThrow(
      BadRequestException,
    );
  });

  it('não é lista é 400', () => {
    expect(() => parseItemDiscounts('2.16', 'itemDiscounts')).toThrow(
      'Campo "itemDiscounts" inválido: recebido "2.16", esperado lista com 0 a 500 itens',
    );
  });
});

describe('assertNoInvoiceDiscounts', () => {
  it('permite ausência ou lista vazia', () => {
    expect(() => assertNoInvoiceDiscounts(undefined)).not.toThrow();
    expect(() => assertNoInvoiceDiscounts([])).not.toThrow();
  });

  it('desconto de item num gasto sem nota é 400', () => {
    expect(() =>
      assertNoInvoiceDiscounts([{ position: 1, discount: '1.00' }]),
    ).toThrow('Campo "itemDiscounts" sem nota');
  });
});
