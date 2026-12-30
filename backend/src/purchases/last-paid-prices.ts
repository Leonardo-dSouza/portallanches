import { Inject, Injectable } from '@nestjs/common';
import {
  PURCHASE_REPOSITORY,
  type PurchaseRepository,
} from './purchase-repository.js';
import type { LastPaidPrice, LastPaidPriceReader } from './purchases.api.js';

/**
 * O último valor pago de poucos insumos, um de cada vez. Não usa o `listLastPrices` de propósito:
 * ele lê todas as compras e já derrubou o Postgres da produção por memória (2026-11-23).
 *
 * @example (await lastPaidPrices.lastPaid([20])).get(20)?.paidPerUnit // '5.49'
 */
@Injectable()
export class LastPaidPrices implements LastPaidPriceReader {
  constructor(
    @Inject(PURCHASE_REPOSITORY)
    private readonly purchases: Pick<PurchaseRepository, 'listSupplyPrices'>,
  ) {}

  async lastPaid(supplyIds: number[]): Promise<Map<number, LastPaidPrice>> {
    const found = new Map<number, LastPaidPrice>();
    for (const supplyId of new Set(supplyIds)) {
      const [newest] = await this.purchases.listSupplyPrices(supplyId);
      if (!newest) continue;
      const { paidPerUnit, issuedAt } = newest;
      found.set(supplyId, { paidPerUnit, purchasedAt: issuedAt });
    }
    return found;
  }
}
