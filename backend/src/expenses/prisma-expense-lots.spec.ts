import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { restoreExpenseLots } from './prisma-expense-lots.js';

interface FakeReversedLot {
  id: number;
  supplyId: number;
  reversal: string | null;
}

/** Transação fake de `restoreExpenseLots`: lotes estornados e o que a restauração grava. */
class FakeLotsTx {
  lots: FakeReversedLot[] = [];
  readonly lotUpdates: unknown[] = [];
  readonly movements: unknown[] = [];

  readonly stockLot = {
    findMany: async () =>
      this.lots.map((lot) => ({
        id: lot.id,
        supplyId: lot.supplyId,
        movements:
          lot.reversal === null
            ? []
            : [{ quantity: new Prisma.Decimal(lot.reversal) }],
      })),
    update: async (args: unknown) => this.lotUpdates.push(args),
  };

  readonly stockMovement = {
    create: async (args: unknown) => this.movements.push(args),
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

describe('restoreExpenseLots', () => {
  it('devolve a cada lote o último estorno numa ENTRY; lote sem estorno fica', async () => {
    const tx = new FakeLotsTx();
    tx.lots = [
      { id: 14, supplyId: 30, reversal: '-2.5' },
      { id: 15, supplyId: 31, reversal: null },
    ];
    await restoreExpenseLots(tx.asTx(), 12, new Date(), 1);
    expect(tx.lotUpdates).toHaveLength(1);
    const [update] = tx.lotUpdates as {
      where: { id: number };
      data: { remaining: { increment: Prisma.Decimal }; reversedAt: null };
    }[];
    expect(update.where).toEqual({ id: 14 });
    expect(update.data.remaining.increment.toString()).toBe('2.5');
    expect(update.data.reversedAt).toBeNull();
    expect(tx.movements).toEqual([
      {
        data: {
          supplyId: 30,
          lotId: 14,
          kind: 'ENTRY',
          quantity: new Prisma.Decimal('2.5'),
          createdById: 1,
        },
      },
    ]);
  });
});
