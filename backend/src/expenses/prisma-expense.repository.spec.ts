import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { PlannedInvoiceStockLot } from '../purchases/invoice-stock-entry.js';
import type { EntryLotWriter, NewLot } from '../stock/stock.api.js';
import type { ResolvedExpenseItem } from './expense-repository.js';
import { PrismaExpenseRepository } from './prisma-expense.repository.js';

/** A porta do estoque (Bloco 6): guarda cada lote de entrada que o gasto lança. */
class FakeEntryLotWriter implements EntryLotWriter {
  readonly lots: NewLot[] = [];

  async createEntry(_tx: Prisma.TransactionClient, lot: NewLot): Promise<void> {
    this.lots.push(lot);
  }
}

const EXPENSE_ROW = {
  id: 30,
  closingId: 12,
  createdById: 2,
  expenseTypeId: 1,
  description: null,
  amount: new Prisma.Decimal('36'),
  canceledAt: null,
  canceledById: null,
  invoice: null,
  items: [],
};

/** Banco do gasto: a nota tem só o item da posição 1 (id 501); o item novo do gasto é o 81. */
class FakeExpenseDb {
  readonly expense = {
    create: async () => ({ id: 30 }),
    findUniqueOrThrow: async () => EXPENSE_ROW,
    update: async () => EXPENSE_ROW,
  };

  readonly expenseItem = {
    create: async () => ({ id: 81 }),
    findMany: async () => [],
    deleteMany: async () => ({ count: 0 }),
  };

  readonly purchaseInvoice = {
    updateMany: async () => ({ count: 1 }),
    findUniqueOrThrow: async () => ({ items: [{ id: 501, position: 1 }] }),
  };

  async $transaction<T>(work: (tx: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

const item = (enterStock: boolean): ResolvedExpenseItem => ({
  position: 1,
  supplyId: 24,
  supplyName: 'Pão de hambúrguer',
  countUnit: 'un',
  typedAmount: '36',
  packageName: null,
  quantity: '36',
  amount: '36.00',
  expiresOn: null,
  enterStock,
});

const invoiceLot = (position: number): PlannedInvoiceStockLot => ({
  position,
  supplyId: 7,
  quantity: '2',
  expiresOn: '2026-12-30',
  unitCost: '30.23',
});

const DATA = { expenseTypeId: 1, description: null, amount: '36.00' };

function repoWith(lots: FakeEntryLotWriter) {
  return new PrismaExpenseRepository(
    new FakeExpenseDb() as unknown as PrismaClient,
    lots,
  );
}

describe('PrismaExpenseRepository lança o estoque pela porta (Bloco 6)', () => {
  it('criar: lote do item que entra no estoque e lote da nota, ligados à origem', async () => {
    const lots = new FakeEntryLotWriter();

    await repoWith(lots).create(
      12,
      2,
      DATA,
      null,
      undefined,
      [item(true), { ...item(false), position: 2 }],
      [invoiceLot(1)],
    );

    expect(lots.lots).toEqual([
      {
        supplyId: 24,
        quantity: '36',
        expiresOn: null,
        createdById: 2,
        unitCost: '1',
        expenseItemId: 81,
      },
      {
        supplyId: 7,
        quantity: '2',
        expiresOn: '2026-12-30',
        createdById: 2,
        unitCost: '30.23',
        invoiceItemId: 501,
      },
    ]);
  });

  it('editar: item novo entra no estoque; lote da nota sem item na posição fica sem ligação', async () => {
    const lots = new FakeEntryLotWriter();

    await repoWith(lots).update(
      30,
      DATA,
      { kind: 'keep' },
      undefined,
      [item(true)],
      3,
      [invoiceLot(9)],
    );

    expect(lots.lots).toMatchObject([
      { supplyId: 24, createdById: 3, expenseItemId: 81 },
      { supplyId: 7, createdById: 3, invoiceItemId: null },
    ]);
  });
});
