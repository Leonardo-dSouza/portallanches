import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  ConsumedLine,
  ConsumptionHistory,
  ConsumptionSource,
} from '../contracts/consumption-source.js';
import type { MenuRecipe } from '../domain/recipe-book.js';

type ItemRow = { productId: number; quantity: number; removals: unknown };

/** O que a consulta traz de cada fechamento: pedidos não cancelados e consumos internos. */
export type ClosingRow = {
  businessDate: Date;
  orders: { items: ItemRow[] }[];
  staffConsumptions: { items: ItemRow[] }[];
};

/** Composição gravada de um produto (`product_components` e `product_bundle_items`). */
export type ProductRecipeRow = {
  id: number;
  components: { supplyId: number; quantity: { toString(): string } }[];
  bundleItems: { itemProductId: number; quantity: number }[];
};

const RECIPE_FIELDS = {
  id: true,
  components: { select: { supplyId: true, quantity: true } },
  bundleItems: { select: { itemProductId: true, quantity: true } },
} as const;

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
export function toConsumptionHistory(
  rows: ClosingRow[],
): Omit<ConsumptionHistory, 'recipes'> {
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

const toMenuRecipe = (row: ProductRecipeRow): MenuRecipe => ({
  id: row.id,
  components: row.components.map((component) => ({
    supplyId: component.supplyId,
    quantity: component.quantity.toString(),
  })),
  bundleItems: row.bundleItems.map((item) => ({
    productId: item.itemProductId,
    quantity: item.quantity,
  })),
});

/** Vendas (balcão, entrega e iFood; cancelados fora) e consumo interno por noite, com as composições. */
@Injectable()
export class PrismaConsumptionSource implements ConsumptionSource {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async history(from: string, to: string): Promise<ConsumptionHistory> {
    const [closings, products] = await Promise.all([
      this.closingsBetween(from, to),
      // Sem filtro de ativo: produto desativado também foi vendido nas noites do período.
      this.prisma.product.findMany({ select: RECIPE_FIELDS }),
    ]);
    return {
      ...toConsumptionHistory(closings),
      recipes: products.map(toMenuRecipe),
    };
  }

  private async closingsBetween(
    from: string,
    to: string,
  ): Promise<ClosingRow[]> {
    return this.prisma.dailyClosing.findMany({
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
  }
}
