import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  buildStockCandidates,
  planExpenseInvoiceStock,
  type InvoiceSupplyLink,
  type StockInvoiceItem,
} from './invoice-stock-entry.js';

const ITEMS: StockInvoiceItem[] = [
  {
    position: 1,
    code: '1128810',
    quantity: '2',
    unit: 'CX',
    unitPrice: '44.89',
    paidUnitPrice: '44.89',
  },
  {
    position: 2,
    code: '7890001',
    quantity: '1',
    unit: 'FD',
    unitPrice: '41.88',
    paidUnitPrice: '41.88',
  },
  {
    position: 3,
    code: '9999999',
    quantity: '1',
    unit: 'UN',
    unitPrice: '5.98',
    paidUnitPrice: '5.98',
  },
];

const LINKS: InvoiceSupplyLink[] = [
  {
    code: '1128810',
    supplyId: 5,
    supplyName: 'Hambúrguer 56g',
    countUnit: 'un',
    baseQuantity: '36',
    unit: null,
    deductOnSale: true,
  },
  {
    code: '7890001',
    supplyId: 30,
    supplyName: 'Coca-Cola 2L',
    countUnit: 'un',
    baseQuantity: '6',
    unit: 'FD',
    deductOnSale: true,
  },
  {
    code: '9999999',
    supplyId: 40,
    supplyName: 'Guardanapo',
    countUnit: 'pct',
    baseQuantity: '1',
    unit: null,
    deductOnSale: false,
  },
];

// Nota 86 da Spani (2026-12-05): o código do fardo veio como 12 UN e entrou como 144 latas.
const AMSTEL_LINK: InvoiceSupplyLink = {
  code: '16809',
  supplyId: 85,
  supplyName: 'Amstel Lata 350ml',
  countUnit: 'un',
  baseQuantity: '12',
  unit: 'FD',
  deductOnSale: true,
};
const AMSTEL_LOOSE: StockInvoiceItem = {
  position: 9,
  code: '16809',
  quantity: '12',
  unit: 'UN',
  unitPrice: '3.09',
  paidUnitPrice: '3.09',
};

describe('invoice-stock-entry', () => {
  it('linha avulsa (UN) de código ligado como fardo (FD) entra 12 latas, não 144', () => {
    expect(buildStockCandidates([AMSTEL_LOOSE], [], [AMSTEL_LINK])).toEqual([
      {
        position: 9,
        supplyId: 85,
        supplyName: 'Amstel Lata 350ml',
        quantity: '12',
        countUnit: 'un',
      },
    ]);
  });

  it('lote da linha avulsa custa o preço da lata (3.09), não o do fardo dividido', () => {
    const [lot] = planExpenseInvoiceStock(
      [AMSTEL_LOOSE],
      [],
      [AMSTEL_LINK],
      [{ position: 9, expiresOn: null }],
    );
    expect(lot).toMatchObject({ quantity: '12', unitCost: '3.09' });
  });

  it('buildStockCandidates exclui itens fora da lanchonete e sem deductOnSale', () => {
    expect(buildStockCandidates(ITEMS, [1], LINKS)).toEqual([
      {
        position: 2,
        supplyId: 30,
        supplyName: 'Coca-Cola 2L',
        quantity: '6',
        countUnit: 'un',
      },
    ]);
  });

  it('planExpenseInvoiceStock converte 2 caixas × 36 em 72 un com custo 1.2469', () => {
    expect(
      planExpenseInvoiceStock(ITEMS, [], LINKS, [
        { position: 1, expiresOn: '2026-12-01' },
      ]),
    ).toEqual([
      {
        position: 1,
        supplyId: 5,
        quantity: '72',
        expiresOn: '2026-12-01',
        unitCost: '1.2469',
      },
    ]);
  });

  it('planExpenseInvoiceStock rejeita posição que não é candidata com 400 e a posição', () => {
    expect(() =>
      planExpenseInvoiceStock(ITEMS, [2], LINKS, [
        { position: 2, expiresOn: null },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      planExpenseInvoiceStock(ITEMS, [], LINKS, [
        { position: 3, expiresOn: null },
      ]),
    ).toThrow(/3/);
  });
});

describe('lote pelo unitário pago (desconto por item, 2026-12-19)', () => {
  it('o custo do lote usa o unitário com o desconto do item', () => {
    const coca: StockInvoiceItem = {
      position: 2,
      code: '7890001',
      quantity: '6',
      unit: 'UN',
      unitPrice: '7.15',
      paidUnitPrice: '6.7900',
    };
    const looseLink: InvoiceSupplyLink = {
      ...LINKS[1],
      baseQuantity: '1',
      unit: null,
    };
    const [lot] = planExpenseInvoiceStock(
      [coca],
      [],
      [looseLink],
      [{ position: 2, expiresOn: null }],
    );
    expect(lot.unitCost).toBe('6.79');
  });
});
