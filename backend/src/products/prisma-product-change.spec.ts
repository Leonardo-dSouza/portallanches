import { Prisma } from '../generated/prisma/client.js';
import { PrismaProductChangeWriter } from './prisma-product-change.js';

interface RecordedWrite {
  table: string;
  args: unknown;
}

/** Transação fake: o produto 9 custa R$ 17,80, está ativo e guarda cada escrita na ordem. */
class FakeProductTx {
  readonly writes: RecordedWrite[] = [];

  readonly product = {
    findUniqueOrThrow: async () => ({
      id: 9,
      salePrice: new Prisma.Decimal('17.80'),
      active: true,
      deactivatedOn: null,
    }),
    update: async (args: unknown) => {
      this.writes.push({ table: 'product', args });
    },
  };

  readonly productPriceHistory = {
    createMany: async (args: unknown) => {
      this.writes.push({ table: 'productPriceHistory', args });
    },
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

describe('PrismaProductChangeWriter', () => {
  it('guarda o preço antigo até ontem e grava o novo no produto', async () => {
    const tx = new FakeProductTx();

    await new PrismaProductChangeWriter().change(
      tx.asTx(),
      9,
      { salePrice: '19.90' },
      '2026-10-10',
    );

    expect(tx.writes).toEqual([
      {
        table: 'productPriceHistory',
        args: {
          data: [
            {
              productId: 9,
              salePrice: '17.80',
              validUntil: new Date('2026-10-09T00:00:00Z'),
            },
          ],
          skipDuplicates: true,
        },
      },
      {
        table: 'product',
        args: {
          where: { id: 9 },
          data: { salePrice: '19.90', deactivatedOn: null },
        },
      },
    ]);
  });
});
