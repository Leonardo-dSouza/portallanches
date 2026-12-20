import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { buildPriceBoard } from './price-board.js';
import { listLinkedPurchases } from './prisma-price-board.js';
import { RecordingPurchasePrisma } from './purchase-prisma.fixture.js';

const RANGE = {
  from: new Date('2026-10-01T03:00:00Z'),
  until: new Date('2026-12-01T03:00:00Z'),
};

function prismaWith(
  links: unknown[],
  items: unknown[],
  expenseItems: unknown[] = [],
) {
  return {
    vendorItemLink: { findMany: vi.fn().mockResolvedValue(links) },
    purchaseInvoiceItem: { findMany: vi.fn().mockResolvedValue(items) },
    expenseItem: { findMany: vi.fn().mockResolvedValue(expenseItems) },
  } as unknown as PrismaClient;
}

const decimal = (value: string) => ({ toString: () => value });
const money = (value: string) => ({
  toString: () => value,
  toFixed: () => value,
});

function boardLink(vendorId: number, code: string, supplyId: number) {
  return {
    vendorId,
    code,
    productName: `Produto ${code}`,
    baseQuantity: decimal('1'),
    supply: { id: supplyId, name: `Insumo ${supplyId}`, countUnit: 'un' },
  };
}

function boardItem(vendorId: number, code: string, invoiceId: number) {
  return {
    code,
    description: `ITEM ${code}`,
    position: 1,
    quantity: decimal('1'),
    unitPrice: decimal('10'),
    discount: decimal('0'),
    total: decimal('10'),
    invoice: {
      id: invoiceId,
      issuedAt: new Date('2026-11-14T10:00:00Z'),
      vendorId,
      vendor: { nickname: `Fornecedor ${vendorId}`, legalName: 'RAZAO' },
    },
  };
}

// 2026-11-23: o OR com uma entrada por ligação levava o Postgres da produção ao teto de 768 MB. O banco
// filtra por IN; o casamento exato fornecedor|código continua no JS.
describe('listLinkedPurchases sem OR por ligação', () => {
  it('listLinkedPurchases filtra por IN, sem OR, e mantém o período', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [
        boardLink(1, '100', 10),
        boardLink(2, '100', 20),
        boardLink(1, '200', 30),
      ],
      items: [],
    });

    await listLinkedPurchases(fake.asPrisma(), RANGE);

    expect(fake.itemWheres).toEqual([
      {
        outsideBusiness: false,
        code: { in: ['100', '200'] },
        invoice: {
          issuedAt: { gte: RANGE.from, lt: RANGE.until },
          vendorId: { in: [1, 2] },
          expense: { canceledAt: null },
        },
      },
    ]);
    expect(fake.expenseItemWheres).toEqual([
      {
        amount: { not: null },
        expense: {
          canceledAt: null,
          createdAt: { gte: RANGE.from, lt: RANGE.until },
        },
      },
    ]);
  });

  it('listLinkedPurchases ignora o código ligado só em outro fornecedor', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [boardLink(1, '100', 10), boardLink(2, '200', 20)],
      items: [boardItem(2, '100', 21), boardItem(1, '100', 11)],
    });

    const purchases = await listLinkedPurchases(fake.asPrisma(), RANGE);

    expect(purchases.map((p) => [p.purchaseKey, p.supplyId])).toEqual([
      ['n11', 10],
    ]);
  });
});

describe('listLinkedPurchases', () => {
  it('junta a compra à ligação: insumo, produto com a marca e embalagem', async () => {
    const prisma = prismaWith(
      [
        {
          vendorId: 1,
          code: '1128810',
          productName: 'Bacon Seara kg',
          baseQuantity: decimal('1'),
          supply: { id: 10, name: 'Bacon', countUnit: 'kg' },
        },
        {
          vendorId: 2,
          code: '3210',
          productName: null,
          baseQuantity: decimal('1'),
          supply: { id: 10, name: 'Bacon', countUnit: 'kg' },
        },
      ],
      [
        {
          code: '1128810',
          description: 'BACON SEARA PD kg',
          position: 3,
          quantity: decimal('2'),
          unitPrice: decimal('36.90'),
          discount: decimal('0'),
          total: decimal('73.80'),
          invoice: {
            id: 11,
            issuedAt: new Date('2026-11-11T12:00:00Z'),
            vendorId: 1,
            vendor: { nickname: 'Assaí', legalName: 'SENDAS' },
          },
        },
        {
          code: '3210',
          description: 'BACON SEARA PEDACO DEF ATC kg',
          position: 1,
          quantity: decimal('1'),
          unitPrice: decimal('38.50'),
          discount: decimal('0'),
          total: decimal('38.50'),
          invoice: {
            id: 3,
            issuedAt: new Date('2026-10-28T12:00:00Z'),
            vendorId: 2,
            vendor: { nickname: null, legalName: 'SPANI ATACADISTA' },
          },
        },
      ],
    );

    const purchases = await listLinkedPurchases(prisma, RANGE);

    expect(purchases[0]).toEqual({
      supplyId: 10,
      supplyName: 'Bacon',
      countUnit: 'kg',
      productName: 'Bacon Seara kg',
      marketKey: 'v1',
      vendorName: 'Assaí',
      purchaseKey: 'n11',
      issuedAt: new Date('2026-11-11T12:00:00Z'),
      position: 3,
      unitPrice: '36.90',
      paidUnitPrice: '36.90',
      quantity: '2',
      baseQuantity: '1',
      total: '73.80',
      discount: '0',
    });
    // Ligação antiga sem produto: a descrição da nota.
    expect(purchases[1].productName).toBe('BACON SEARA PEDACO DEF ATC kg');
  });

  it('sem ligação nenhuma não lê as notas, mas inclui itens de gasto com valor', async () => {
    const readItems = vi.fn();
    const prisma = {
      vendorItemLink: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseInvoiceItem: { findMany: readItems },
      expenseItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            position: 1,
            quantity: decimal('48'),
            amount: money('69.60'),
            supply: { id: 10, name: 'Pão de Hambúrguer', countUnit: 'un' },
            expense: {
              id: 34,
              createdAt: new Date('2026-11-15T20:00:00Z'),
              expenseTypeId: 5,
              expenseType: { name: 'Pães e Cia' },
            },
          },
        ]),
      },
    } as unknown as PrismaClient;

    const purchases = await listLinkedPurchases(prisma, RANGE);
    expect(readItems).not.toHaveBeenCalled();
    expect(purchases).toEqual([
      {
        supplyId: 10,
        supplyName: 'Pão de Hambúrguer',
        countUnit: 'un',
        productName: 'Pão de Hambúrguer',
        marketKey: 't5',
        vendorName: 'Pães e Cia',
        purchaseKey: 'g34',
        issuedAt: new Date('2026-11-15T20:00:00Z'),
        position: 1,
        unitPrice: '69.60',
        paidUnitPrice: '69.60',
        quantity: '1',
        baseQuantity: '48',
        total: '69.60',
        discount: '0.00',
      },
    ]);
    const [row] = buildPriceBoard(purchases);
    expect(row.last).toMatchObject({
      vendorName: 'Pães e Cia',
      paidPerUnit: '1.45',
    });
  });

  it('lata avulsa (UN) de código ligado como fardo (FD) entra no quadro com base 1', async () => {
    const prisma = prismaWith(
      [
        {
          ...boardLink(3, '16809', 85),
          baseQuantity: decimal('12'),
          unit: 'FD',
        },
      ],
      [
        {
          ...boardItem(3, '16809', 86),
          unit: 'UN',
          unitPrice: decimal('3.09'),
          discount: decimal('0'),
        },
      ],
    );

    const [purchase] = await listLinkedPurchases(prisma, RANGE);

    expect(purchase).toMatchObject({ unitPrice: '3.09', baseQuantity: '1' });
  });
});
