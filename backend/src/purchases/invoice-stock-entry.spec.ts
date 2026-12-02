import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  buildStockCandidates,
  planExpenseInvoiceStock,
  type InvoiceSupplyLink,
  type StockInvoiceItem,
} from './invoice-stock-entry.js';

const ITEMS: StockInvoiceItem[] = [
  { position: 1, code: '1128810', quantity: '2', unitPrice: '44.89' },
  { position: 2, code: '7890001', quantity: '1', unitPrice: '41.88' },
  { position: 3, code: '9999999', quantity: '1', unitPrice: '5.98' },
];

const LINKS: InvoiceSupplyLink[] = [
  {
    code: '1128810',
    supplyId: 5,
    supplyName: 'Hambúrguer 56g',
    countUnit: 'un',
    baseQuantity: '36',
    deductOnSale: true,
  },
  {
    code: '7890001',
    supplyId: 30,
    supplyName: 'Coca-Cola 2L',
    countUnit: 'un',
    baseQuantity: '6',
    deductOnSale: true,
  },
  {
    code: '9999999',
    supplyId: 40,
    supplyName: 'Guardanapo',
    countUnit: 'pct',
    baseQuantity: '1',
    deductOnSale: false,
  },
];

describe('invoice-stock-entry', () => {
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
