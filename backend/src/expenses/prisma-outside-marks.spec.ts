import type { Prisma } from '../generated/prisma/client.js';
import {
  PrismaOutsideMarksWriter,
  replaceItemDiscounts,
} from './prisma-outside-marks.js';

/** Itens da nota na transação: guarda cada `updateMany` na ordem. */
class FakeInvoiceItemsTx {
  readonly updates: unknown[] = [];

  readonly purchaseInvoiceItem = {
    updateMany: async (args: unknown) => {
      this.updates.push(args);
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
