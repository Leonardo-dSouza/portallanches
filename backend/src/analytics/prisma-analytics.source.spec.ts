import { describe, expect, it } from 'vitest';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { PrismaAnalyticsSource } from './prisma-analytics.source.js';

/** Banco dos gastos: um gás de R$ 120, e guarda o filtro que a Análise pediu. */
class FakeExpenseTable {
  lastWhere: unknown;

  readonly expense = {
    findMany: async (args: { where: unknown }) => {
      this.lastWhere = args.where;
      return [
        {
          amount: new Prisma.Decimal('120'),
          expenseType: { id: 4, name: 'Gás' },
        },
      ];
    },
  };
}

describe('PrismaAnalyticsSource.listExpenses (2026-12-17)', () => {
  it('lê os gastos não cancelados das noites, com o tipo', async () => {
    const db = new FakeExpenseTable();
    const source = new PrismaAnalyticsSource(db as unknown as PrismaClient);
    const rows = await source.listExpenses([10, 11]);
    expect(db.lastWhere).toEqual({
      closingId: { in: [10, 11] },
      canceledAt: null,
    });
    expect(rows).toEqual([{ typeId: 4, typeName: 'Gás', amount: '120.00' }]);
  });
});
