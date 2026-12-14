import type { Prisma } from '../generated/prisma/client.js';
import { PrismaOrderEventWriter } from './prisma-order-events.js';

/** A tabela do histórico dentro da transação: guarda o que o `create` recebeu. */
class FakeOrderEventTable {
  readonly created: unknown[] = [];

  async create(args: { data: unknown }): Promise<void> {
    this.created.push(args.data);
  }
}

function txWith(table: FakeOrderEventTable): Prisma.TransactionClient {
  return { orderEvent: table } as unknown as Prisma.TransactionClient;
}

describe('PrismaOrderEventWriter', () => {
  it('grava o passo na transação recebida, com o kind na coluna', async () => {
    const table = new FakeOrderEventTable();

    await new PrismaOrderEventWriter().write(txWith(table), 7, {
      userId: 2,
      managerAuthorized: false,
      details: { kind: 'FIADO_DUE_DATE', from: null, to: '2026-12-20' },
    });

    expect(table.created).toEqual([
      {
        orderId: 7,
        userId: 2,
        kind: 'FIADO_DUE_DATE',
        managerAuthorized: false,
        managerUserId: null,
        details: { from: null, to: '2026-12-20' },
      },
    ]);
  });
});
