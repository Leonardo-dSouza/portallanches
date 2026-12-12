import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  ConsumedLine,
  ConsumptionHistory,
  ConsumptionSource,
} from '../contracts/consumption-source.js';

type ItemRow = { productId: number; quantity: number; removals: unknown };

/** O que a consulta traz de cada fechamento: pedidos não cancelados e consumos internos. */
export type ClosingRow = {
  businessDate: Date;
  orders: { items: ItemRow[] }[];
  staffConsumptions: { items: ItemRow[] }[];
};

const ITEM_FIELDS = {
  productId: true,
  quantity: true,
  removals: true,
} as const;

const removedIds = (removals: unknown): number[] =>
  Array.isArray(removals)
    ? removals
        .map((removal: { supplyId?: unknown }) => removal?.supplyId)
        .filter((id): id is number => typeof id === 'number')
    : [];

const linesOf = (businessDate: string, items: ItemRow[]): ConsumedLine[] =>
  items.map((item) => ({
    businessDate,
    productId: item.productId,
    quantity: item.quantity,
    removedSupplyIds: removedIds(item.removals),
  }));

/**
 * Fechamentos → noites com expediente (algum pedido válido, como `closing/had-business.ts`) e as linhas
 * gravadas de pedidos e consumos internos, cada item, pão escolhido e adicional numa linha.
 *
 * @example toConsumptionHistory(rows).openNights // ['2026-12-11']
 */
export function toConsumptionHistory(rows: ClosingRow[]): ConsumptionHistory {
  const nights = rows.map((row) => ({
    businessDate: row.businessDate.toISOString().slice(0, 10),
    row,
  }));
  return {
    openNights: nights
      .filter(({ row }) => row.orders.length > 0)
      .map(({ businessDate }) => businessDate),
    lines: nights.flatMap(({ businessDate, row }) => [
      ...row.orders.flatMap((order) => linesOf(businessDate, order.items)),
      ...row.staffConsumptions.flatMap((use) =>
        linesOf(businessDate, use.items),
      ),
    ]),
  };
}

/** Vendas (balcão, entrega e iFood; cancelados fora) e consumo interno por noite. */
@Injectable()
export class PrismaConsumptionSource implements ConsumptionSource {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async history(from: string, to: string): Promise<ConsumptionHistory> {
    const rows = await this.prisma.dailyClosing.findMany({
      where: { businessDate: { gte: new Date(from), lte: new Date(to) } },
      orderBy: { businessDate: 'asc' },
      select: {
        businessDate: true,
        orders: {
          where: { canceledAt: null },
          select: { items: { select: ITEM_FIELDS } },
        },
        staffConsumptions: { select: { items: { select: ITEM_FIELDS } } },
      },
    });
    return toConsumptionHistory(rows);
  }
}
