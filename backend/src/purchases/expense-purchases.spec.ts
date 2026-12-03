import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { listExpensePurchases } from './expense-purchases.js';

const decimal = (value: string) => ({ toString: () => value });
const money = (value: string) => ({
  toString: () => value,
  toFixed: () => value,
});

interface FakeExpenseSeed {
  id: number;
  amount: ReturnType<typeof money>;
  createdAt: Date;
  canceledAt: Date | null;
  hasInvoice: boolean;
  closing: { businessDate: Date };
  expenseType: { name: string };
  items: {
    position: number;
    supplyId: number;
    packageName: string | null;
    quantity: ReturnType<typeof decimal>;
    amount: ReturnType<typeof money> | null;
    expiresOn: Date | null;
    enterStock: boolean;
    supply: { name: string; countUnit: string };
  }[];
}

/**
 * Fake do Prisma para `listExpensePurchases`: guarda `where` e `orderBy` e aplica o filtro de
 * ativos, sem nota, com itens e noite dentro do período.
 */
class FakeExpensePurchasePrisma {
  lastWhere: unknown;
  lastOrderBy: unknown;

  constructor(private readonly rows: FakeExpenseSeed[]) {}

  asPrisma(): PrismaClient {
    return {
      expense: {
        findMany: async (args: { where: unknown; orderBy: unknown }) => {
          this.lastWhere = args.where;
          this.lastOrderBy = args.orderBy;
          return this.filtered(
            args.where as {
              closing: { businessDate: { gte: Date; lte: Date } };
            },
          );
        },
      },
    } as unknown as PrismaClient;
  }

  private filtered(where: {
    closing: { businessDate: { gte: Date; lte: Date } };
  }): FakeExpenseSeed[] {
    const { gte, lte } = where.closing.businessDate;
    return this.rows
      .filter(
        (r) =>
          r.canceledAt === null &&
          !r.hasInvoice &&
          r.items.length > 0 &&
          r.closing.businessDate >= gte &&
          r.closing.businessDate <= lte,
      )
      .sort(
        (a, b) =>
          b.closing.businessDate.getTime() - a.closing.businessDate.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      );
  }
}

describe('listExpensePurchases', () => {
  it('filtra ativos, sem nota, com itens e ordena por noite desc e criação desc', async () => {
    const fake = new FakeExpensePurchasePrisma([
      {
        id: 1,
        amount: money('100.00'),
        createdAt: new Date('2026-11-10T22:00:00Z'),
        canceledAt: new Date('2026-11-10T23:00:00Z'),
        hasInvoice: false,
        closing: { businessDate: new Date('2026-11-10T00:00:00Z') },
        expenseType: { name: 'Cancelado' },
        items: [
          {
            position: 1,
            supplyId: 10,
            packageName: null,
            quantity: decimal('10.000'),
            amount: money('100.00'),
            expiresOn: null,
            enterStock: true,
            supply: { name: 'Pão', countUnit: 'un' },
          },
        ],
      },
      {
        id: 2,
        amount: money('80.00'),
        createdAt: new Date('2026-11-10T22:00:00Z'),
        canceledAt: null,
        hasInvoice: true,
        closing: { businessDate: new Date('2026-11-10T00:00:00Z') },
        expenseType: { name: 'Com Nota' },
        items: [
          {
            position: 1,
            supplyId: 10,
            packageName: null,
            quantity: decimal('10.000'),
            amount: money('80.00'),
            expiresOn: null,
            enterStock: true,
            supply: { name: 'Pão', countUnit: 'un' },
          },
        ],
      },
      {
        id: 3,
        amount: money('50.00'),
        createdAt: new Date('2026-11-10T22:00:00Z'),
        canceledAt: null,
        hasInvoice: false,
        closing: { businessDate: new Date('2026-11-10T00:00:00Z') },
        expenseType: { name: 'Sem Itens' },
        items: [],
      },
      {
        id: 4,
        amount: money('130.00'),
        createdAt: new Date('2026-11-11T20:00:00Z'),
        canceledAt: null,
        hasInvoice: false,
        closing: { businessDate: new Date('2026-11-11T00:00:00Z') },
        expenseType: { name: 'Pães e Cia' },
        items: [
          {
            position: 1,
            supplyId: 10,
            packageName: 'pacote 48',
            quantity: decimal('48.000'),
            amount: money('69.60'),
            expiresOn: new Date('2026-11-20T00:00:00Z'),
            enterStock: true,
            supply: { name: 'Pão Brioche', countUnit: 'un' },
          },
          {
            position: 2,
            supplyId: 11,
            packageName: null,
            quantity: decimal('2.500'),
            amount: null,
            expiresOn: null,
            enterStock: false,
            supply: { name: 'Gergelim', countUnit: 'kg' },
          },
        ],
      },
      {
        id: 5,
        amount: money('40.00'),
        createdAt: new Date('2026-11-11T22:00:00Z'),
        canceledAt: null,
        hasInvoice: false,
        closing: { businessDate: new Date('2026-11-11T00:00:00Z') },
        expenseType: { name: 'Hortifruti' },
        items: [
          {
            position: 1,
            supplyId: 12,
            packageName: null,
            quantity: decimal('5.000'),
            amount: money('40.00'),
            expiresOn: null,
            enterStock: false,
            supply: { name: 'Alface', countUnit: 'un' },
          },
        ],
      },
    ]);

    const rows = await listExpensePurchases(fake.asPrisma(), {
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(fake.lastWhere).toEqual({
      canceledAt: null,
      invoice: null,
      items: { some: {} },
      closing: {
        businessDate: {
          gte: new Date('2026-11-01T00:00:00Z'),
          lte: new Date('2026-11-30T00:00:00Z'),
        },
      },
    });
    expect(fake.lastOrderBy).toEqual([
      { closing: { businessDate: 'desc' } },
      { createdAt: 'desc' },
    ]);
    expect(rows.map((r) => r.expenseId)).toEqual([5, 4]);
    expect(rows[0]).toMatchObject({
      expenseId: 5,
      businessDate: '2026-11-11',
      vendorLabel: 'Hortifruti',
      amount: '40.00',
      itemCount: 1,
      stockItemCount: 0,
      priceReview: false,
    });
    expect(rows[1]).toEqual({
      expenseId: 4,
      businessDate: '2026-11-11',
      createdAt: '2026-11-11T20:00:00.000Z',
      vendorLabel: 'Pães e Cia',
      amount: '130.00',
      itemCount: 2,
      stockItemCount: 1,
      priceReview: true,
      items: [
        {
          position: 1,
          supplyId: 10,
          supplyName: 'Pão Brioche',
          quantity: '48',
          unit: 'un',
          packageName: 'pacote 48',
          amount: '69.60',
          expiresOn: '2026-11-20',
          enterStock: true,
        },
        {
          position: 2,
          supplyId: 11,
          supplyName: 'Gergelim',
          quantity: '2.5',
          unit: 'kg',
          packageName: null,
          amount: null,
          expiresOn: null,
          enterStock: false,
        },
      ],
    });
  });

  it('marca priceReview quando soma dos itens difere do gasto', async () => {
    const fake = new FakeExpensePurchasePrisma([
      {
        id: 6,
        amount: money('100.00'),
        createdAt: new Date('2026-11-12T20:00:00Z'),
        canceledAt: null,
        hasInvoice: false,
        closing: { businessDate: new Date('2026-11-12T00:00:00Z') },
        expenseType: { name: 'Gás' },
        items: [
          {
            position: 1,
            supplyId: 20,
            packageName: null,
            quantity: decimal('1.000'),
            amount: money('95.00'),
            expiresOn: null,
            enterStock: true,
            supply: { name: 'Botijão P45', countUnit: 'un' },
          },
        ],
      },
    ]);

    const [row] = await listExpensePurchases(fake.asPrisma(), {
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(row.priceReview).toBe(true);
    expect(row.stockItemCount).toBe(1);
  });
});
