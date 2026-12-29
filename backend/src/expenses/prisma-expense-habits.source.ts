import { Inject, Injectable } from '@nestjs/common';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import type {
  ExpenseHabitsSource,
  PastExpense,
} from './expense-habits.source.js';
import type { ControlledSupply } from './expenses.api.js';

@Injectable()
export class PrismaExpenseHabitsSource implements ExpenseHabitsSource {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async typeUses(since: Date): Promise<ReadonlyMap<number, number>> {
    const rows = await this.prisma.expense.groupBy({
      by: ['expenseTypeId'],
      where: { canceledAt: null, createdAt: { gte: since } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.expenseTypeId, row._count._all]));
  }

  async controlledSupplies(): Promise<ControlledSupply[]> {
    const rows = await this.prisma.supply.findMany({
      where: { active: true, deductOnSale: true },
      orderBy: [{ expenseItems: { _count: 'desc' } }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        countUnit: true,
        packages: { select: { name: true, quantity: true } },
      },
    });
    return rows.map((row) => ({
      ...row,
      packages: row.packages.map(({ name, quantity }) => ({
        name,
        quantity: quantity.toString(),
      })),
    }));
  }

  lastWithSupply(supplyId: number): Promise<PastExpense | null> {
    return this.last({ items: { some: { supplyId } } });
  }

  lastWithItem(item: string): Promise<PastExpense | null> {
    const mode = 'insensitive' as const;
    return this.last({
      OR: [
        { description: { equals: item, mode } },
        { description: { startsWith: `${item} · `, mode } },
      ],
    });
  }

  private last(where: Prisma.ExpenseWhereInput): Promise<PastExpense | null> {
    return this.prisma.expense.findFirst({
      where: { canceledAt: null, ...where },
      orderBy: { id: 'desc' },
      select: { expenseTypeId: true, description: true },
    });
  }
}
