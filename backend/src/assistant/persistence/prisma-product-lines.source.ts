import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  BundleRecipe,
  ProductLine,
  ProductLinesSource,
} from '../contracts/product-lines-source.js';
import type { ItemAlias, SearchableItem } from '../domain/item-search.js';
import type {
  AliasReader,
  CatalogReader,
  FirstSaleReader,
} from '../tools/tool-reads.js';
import { ALIAS_REPOSITORY } from './alias-repository.js';

type ItemRow = {
  productId: number;
  quantity: number;
  unitPrice: { toString(): string };
  discount: { toString(): string };
  order: { type: string | null };
};

const toProductLine = (row: ItemRow): ProductLine => ({
  productId: row.productId,
  quantity: row.quantity,
  unitPrice: row.unitPrice.toString(),
  discount: row.discount.toString(),
  // Pedido importado da planilha sem tipo era do balcão ou da entrega (o iFood veio depois, em 23/11).
  channel: row.order.type === 'IFOOD' ? 'IFOOD' : 'STORE',
});

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Vendas por produto que a Análise não abre (iFood e combos), o catálogo para a análise de nomes e a
 * primeira venda (o "desde o início").
 *
 * @example await source.lines('2026-11-01', '2026-11-30', [1, 14]) // [{ productId: 1, quantity: 2, unitPrice: '7.00', channel: 'STORE' }]
 */
@Injectable()
export class PrismaProductLinesSource
  implements ProductLinesSource, CatalogReader, FirstSaleReader
{
  constructor(
    @Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient,
    @Inject(ALIAS_REPOSITORY) private readonly aliasBook: AliasReader,
  ) {}

  /** Apelidos de produto que o dono ensinou (camada 0 da análise de nomes). */
  aliases(): Promise<ItemAlias[]> {
    return this.aliasBook.list('PRODUCT');
  }

  async lines(
    from: string,
    to: string,
    productIds: readonly number[],
  ): Promise<ProductLine[]> {
    const businessDate = { gte: new Date(from), lte: new Date(to) };
    const rows = await this.prisma.orderItem.findMany({
      where: {
        productId: { in: [...productIds] },
        order: { canceledAt: null, closing: { businessDate } },
      },
      select: {
        productId: true,
        quantity: true,
        unitPrice: true,
        discount: true,
        order: { select: { type: true } },
      },
    });
    return rows.map(toProductLine);
  }

  async bundles(): Promise<BundleRecipe[]> {
    const rows = await this.prisma.product.findMany({
      where: { bundleItems: { some: {} } },
      select: {
        id: true,
        name: true,
        bundleItems: { select: { itemProductId: true, quantity: true } },
      },
    });
    return rows.map(({ id, name, bundleItems }) => ({
      id,
      name,
      items: bundleItems.map((item) => ({
        productId: item.itemProductId,
        quantity: item.quantity,
      })),
    }));
  }

  async products(): Promise<SearchableItem[]> {
    // Sem filtro de ativo: produto desativado também foi vendido no período (aparece marcado).
    const rows = await this.prisma.product.findMany({
      select: {
        id: true,
        name: true,
        active: true,
        category: { select: { name: true } },
      },
    });
    return rows.map(({ id, name, active, category }) => ({
      id,
      name,
      category: category.name,
      active,
    }));
  }

  async firstSaleDate(): Promise<string | null> {
    const first = await this.prisma.dailyClosing.findFirst({
      where: { orders: { some: { canceledAt: null } } },
      orderBy: { businessDate: 'asc' },
      select: { businessDate: true },
    });
    return first ? isoDate(first.businessDate) : null;
  }
}
