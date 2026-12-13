import { describe, expect, it } from 'vitest';
import type { Prisma } from '../generated/prisma/client.js';
import {
  DEFAULT_IFOOD_COMMISSION_PERCENT,
  IFOOD_PROFIT_PERCENT_KEY,
} from '../settings/ifood-settings.js';
import {
  findIfoodPricing,
  findLastChangeSetId,
} from './prisma-cost-queries.js';

/** Banco fake das consultas de Custos: só as configurações e o último lote. */
class FakeCostDb {
  settings: { key: string; value: string }[] = [];
  lastChangeSetId: number | null = null;

  readonly appSetting = {
    findMany: async (args: { where: { key: { in: string[] } } }) =>
      this.settings.filter((s) => args.where.key.in.includes(s.key)),
  };

  readonly costChangeSet = {
    findFirst: async () =>
      this.lastChangeSetId === null ? null : { id: this.lastChangeSetId },
  };

  asDb(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

describe('findIfoodPricing', () => {
  it('lê o lucro gravado e cai no padrão da comissão ausente', async () => {
    const db = new FakeCostDb();
    db.settings = [{ key: IFOOD_PROFIT_PERCENT_KEY, value: '12' }];
    await expect(findIfoodPricing(db.asDb())).resolves.toEqual({
      profitPercent: '12',
      commissionPercent: DEFAULT_IFOOD_COMMISSION_PERCENT,
    });
  });
});

describe('findLastChangeSetId', () => {
  it('null antes do primeiro lote', async () => {
    await expect(findLastChangeSetId(new FakeCostDb().asDb())).resolves.toBe(
      null,
    );
  });

  it('o id do último lote salvo', async () => {
    const db = new FakeCostDb();
    db.lastChangeSetId = 7;
    await expect(findLastChangeSetId(db.asDb())).resolves.toBe(7);
  });
});
