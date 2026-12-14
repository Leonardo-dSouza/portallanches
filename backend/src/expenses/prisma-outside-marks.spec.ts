import type { Prisma } from '../generated/prisma/client.js';
import { PrismaOutsideMarksWriter } from './prisma-outside-marks.js';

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
