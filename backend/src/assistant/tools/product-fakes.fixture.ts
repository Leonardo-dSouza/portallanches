// Fakes nomeados das leituras de vendas por produto, sobre o catálogo sintético da análise de nomes.
import type { ProductSales } from '../../analytics/product-ranking.js';
import type {
  BundleRecipe,
  ProductLine,
  ProductLinesSource,
} from '../contracts/product-lines-source.js';
import type { SearchableItem } from '../domain/item-search.js';
import { SEARCH_CATALOG } from '../domain/item-search.fixture.js';
import { PII } from './tool-fakes.fixture.js';
import type { ItemAlias } from '../domain/item-search.js';
import type {
  AliasReader,
  AnalyticsReader,
  CatalogReader,
  FirstSaleReader,
} from './tool-reads.js';

type ProductRecords = {
  catalog?: SearchableItem[];
  lines?: ProductLine[];
  bundles?: BundleRecipe[];
  firstSaleDate?: string | null;
  /** Apelidos ensinados (o repositório de mentira serve: a busca vê o que o dono acabou de ensinar). */
  aliases?: AliasReader;
};

/** Linhas, combos, catálogo e primeira venda em memória; guarda os períodos pedidos. */
export class FakeProductRecords
  implements ProductLinesSource, CatalogReader, FirstSaleReader
{
  readonly lineRanges: { from: string; to: string }[] = [];
  readonly lineIds: number[][] = [];
  firstSaleReads = 0;

  constructor(private readonly records: ProductRecords = {}) {}

  async lines(
    from: string,
    to: string,
    productIds: readonly number[],
  ): Promise<ProductLine[]> {
    this.lineRanges.push({ from, to });
    this.lineIds.push([...productIds]);
    const lines = this.records.lines ?? [];
    return lines.filter((line) => productIds.includes(line.productId));
  }

  async bundles(): Promise<BundleRecipe[]> {
    return this.records.bundles ?? [];
  }

  async products(): Promise<SearchableItem[]> {
    return this.records.catalog ?? SEARCH_CATALOG;
  }

  async aliases(): Promise<ItemAlias[]> {
    return (await this.records.aliases?.list('PRODUCT')) ?? [];
  }

  async firstSaleDate(): Promise<string | null> {
    this.firstSaleReads += 1;
    return this.records.firstSaleDate ?? null;
  }
}

/** Uma linha da Análise com o nome do catálogo sintético. */
export function storeSale(
  item: SearchableItem,
  quantity: number,
  revenue: string,
): ProductSales {
  const { id: productId, name, category: categoryName } = item;
  return { productId, name, categoryName, quantity, revenue };
}

/** `AnalyticsService.forRange` só com `byCategory`, e a lista de clientes que não pode vazar. */
export class FakeCategorySales implements AnalyticsReader<'byCategory'> {
  readonly ranges: { from: string; to: string }[] = [];

  constructor(private readonly products: ProductSales[]) {}

  async forRange(from: string, to: string) {
    this.ranges.push({ from, to });
    const quantity = this.products.reduce((sum, row) => sum + row.quantity, 0);
    const category = { categoryName: 'Tudo', quantity, revenue: '0.00' };
    const topCustomers = [{ name: PII[0], phone: PII[1], street: PII[2] }];
    return {
      byCategory: [{ ...category, products: this.products }],
      topCustomers,
    };
  }
}
