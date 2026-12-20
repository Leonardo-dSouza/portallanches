import { Prisma } from '../generated/prisma/client.js';
import {
  PrismaOutsideMarksWriter,
  refreshInvoiceLotCosts,
  replaceItemDiscounts,
} from './prisma-outside-marks.js';

/** Itens da nota na transação: guarda cada `updateMany` na ordem. */
class FakeInvoiceItemsTx {
  readonly updates: unknown[] = [];

  readonly reads: unknown[] = [];

  readonly purchaseInvoiceItem = {
    updateMany: async (args: unknown) => {
      this.updates.push(args);
    },
    findMany: async (args: unknown) => {
      this.reads.push(args);
      return [];
    },
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

describe('PrismaOutsideMarksWriter', () => {
  it('desmarca a nota toda e marca só as posições de fora', async () => {
    const tx = new FakeInvoiceItemsTx();

    await new PrismaOutsideMarksWriter().replace(
      tx.asTx(),
      { invoiceId: 12 },
      [9, 10],
    );

    expect(tx.updates).toEqual([
      { where: { invoiceId: 12 }, data: { outsideBusiness: false } },
      {
        where: { invoiceId: 12, position: { in: [9, 10] } },
        data: { outsideBusiness: true },
      },
    ]);
  });
});

describe('replaceItemDiscounts (2026-12-19)', () => {
  it('zera os descontos da nota toda e grava só os da lista', async () => {
    const tx = new FakeInvoiceItemsTx();

    await replaceItemDiscounts(tx.asTx(), { invoice: { expenseId: 3 } }, [
      { position: 2, discount: '2.16' },
      { position: 5, discount: '2.40' },
    ]);

    expect(tx.updates).toEqual([
      { where: { invoice: { expenseId: 3 } }, data: { discount: '0.00' } },
      {
        where: { invoice: { expenseId: 3 }, position: 2 },
        data: { discount: '2.16' },
      },
      {
        where: { invoice: { expenseId: 3 }, position: 5 },
        data: { discount: '2.40' },
      },
    ]);
  });

  it('lista vazia só zera', async () => {
    const tx = new FakeInvoiceItemsTx();
    await replaceItemDiscounts(tx.asTx(), { invoiceId: 12 }, []);
    expect(tx.updates).toEqual([
      { where: { invoiceId: 12 }, data: { discount: '0.00' } },
    ]);
  });
});

/** Itens com lotes na transação: devolve as linhas dadas e guarda cada custo gravado. */
class FakeLotCostsTx {
  readonly lotUpdates: unknown[] = [];
  lastItemsQuery: unknown;

  constructor(private readonly rows: unknown[]) {}

  readonly purchaseInvoiceItem = {
    findMany: async (args: unknown) => {
      this.lastItemsQuery = args;
      return this.rows;
    },
  };

  readonly stockLot = {
    update: async (args: unknown) => {
      this.lotUpdates.push(args);
    },
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

describe('refreshInvoiceLotCosts (2026-12-19)', () => {
  const dec = (value: string) => new Prisma.Decimal(value);

  it('recalcula o custo de cada lote ativo pelo total pago da linha', async () => {
    const tx = new FakeLotCostsTx([
      {
        unitPrice: dec('7.15'),
        quantity: dec('6'),
        discount: dec('2.16'),
        stockLots: [{ id: 41, quantity: dec('6') }],
      },
      {
        unitPrice: dec('45.49'),
        quantity: dec('1'),
        discount: dec('2.40'),
        stockLots: [{ id: 42, quantity: dec('36') }],
      },
    ]);

    await refreshInvoiceLotCosts(tx.asTx(), { invoice: { expenseId: 3 } });

    expect(tx.lotUpdates).toEqual([
      { where: { id: 41 }, data: { unitCost: '6.7900' } },
      { where: { id: 42 }, data: { unitCost: '1.1969' } },
    ]);
    expect(tx.lastItemsQuery).toMatchObject({
      where: { invoice: { expenseId: 3 } },
      select: { stockLots: { where: { reversedAt: null } } },
    });
  });

  it('item sem lote não grava nada', async () => {
    const tx = new FakeLotCostsTx([
      {
        unitPrice: dec('7.15'),
        quantity: dec('6'),
        discount: dec('0'),
        stockLots: [],
      },
    ]);
    await refreshInvoiceLotCosts(tx.asTx(), { invoiceId: 12 });
    expect(tx.lotUpdates).toEqual([]);
  });
});

describe('PrismaOutsideMarksWriter.replaceDiscounts (porta de Compras, 2026-12-19)', () => {
  it('troca os descontos e relê os itens para refazer o custo dos lotes', async () => {
    const tx = new FakeInvoiceItemsTx();

    await new PrismaOutsideMarksWriter().replaceDiscounts(
      tx.asTx(),
      { invoiceId: 12 },
      [{ position: 2, discount: '2.16' }],
    );

    expect(tx.updates).toEqual([
      { where: { invoiceId: 12 }, data: { discount: '0.00' } },
      { where: { invoiceId: 12, position: 2 }, data: { discount: '2.16' } },
    ]);
    expect(tx.reads).toMatchObject([{ where: { invoiceId: 12 } }]);
  });
});
