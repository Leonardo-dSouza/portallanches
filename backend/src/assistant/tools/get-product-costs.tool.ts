import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import type { ProductCostLine } from '../contracts/report-rows.js';
import { searchItems } from '../domain/item-search.js';
import type { CatalogReader, ProductCostsReader } from './tool-reads.js';

export type ProductCostsInput = {
  filtro: 'todos' | 'abaixo_da_meta';
  busca: string | null;
};

export type ProductCostsOutput = {
  products: ProductCostLine[];
  total: number;
  /** Só na visão do modelo: a tabela do cartão tem todos. */
  truncated: boolean;
  /** Têm as palavras da busca e mais alguma ("bacon" achou o adicional Bacon; o X Bacon fica aqui). */
  similarCount: number;
  /** Nada achado: nomes parecidos. */
  suggestions: string[];
};

type CostSearch = {
  matches(row: ProductCostLine): boolean;
  similarCount: number;
  suggestions: string[];
};

/** Um cardápio inteiro de custos pesa em toda pergunta: o modelo lê as piores margens, o cartão mostra tudo. */
const MODEL_ROWS = 40;

const EVERY_PRODUCT: CostSearch = {
  matches: () => true,
  similarCount: 0,
  suggestions: [],
};

const rowView = (row: ProductCostLine): ProductCostLine => ({
  id: row.id,
  name: row.name,
  salePrice: row.salePrice,
  cmv: row.cmv,
  cmvComplete: row.cmvComplete,
  cmvPercent: row.cmvPercent,
  profit: row.profit,
  marginPercent: row.marginPercent,
  profitTarget: row.profitTarget,
  belowTarget: row.belowTarget,
});

const marginOf = (row: ProductCostLine): number =>
  row.marginPercent === null ? Infinity : Number(row.marginPercent);

/** Pior margem primeiro; sem margem (sem preço), no fim. */
function worstFirst(a: ProductCostLine, b: ProductCostLine): number {
  const [left, right] = [marginOf(a), marginOf(b)];
  return left === right ? a.name.localeCompare(b.name) : left - right;
}

/**
 * CMV, % do CMV, lucro e margem de cada lanche contra a meta (Custos → Cardápio), da pior margem à melhor.
 *
 * @example await tool.handle(call) // { products: [{ name: 'X Bacon', cmv: '9.80', marginPercent: '58.0', ... }] }
 */
export class GetProductCostsTool implements AssistantTool<
  ProductCostsInput,
  ProductCostsOutput
> {
  readonly name = 'get_product_costs';

  constructor(
    private readonly costs: ProductCostsReader,
    private readonly catalog: CatalogReader,
  ) {}

  async handle(call: ToolCall<ProductCostsInput>): Promise<ProductCostsOutput> {
    const { filtro, busca } = call.input();
    const [sheet, search] = await Promise.all([
      this.costs.sheet(),
      this.searchOf(busca),
    ]);
    const products = sheet.products
      .filter((row) => filtro === 'todos' || row.belowTarget)
      .filter(search.matches)
      .map(rowView)
      .sort(worstFirst);
    const { similarCount, suggestions } = search;
    const total = products.length;
    return { products, total, truncated: false, similarCount, suggestions };
  }

  private async searchOf(busca: string | null): Promise<CostSearch> {
    if (!busca) return EVERY_PRODUCT;
    const [items, aliases] = await Promise.all([
      this.catalog.products(),
      this.catalog.aliases(),
    ]);
    const found = searchItems(busca, items, aliases);
    const ids = new Set(found.matches.map((item) => item.id));
    return {
      matches: (row) => ids.has(row.id),
      similarCount: found.similarCount,
      suggestions: found.suggestions.map((item) => item.name),
    };
  }
}

/**
 * O que o modelo lê dos custos: as 40 piores margens (a tabela do cartão tem todos).
 *
 * @example costsForModel(output).truncated // true com 90 lanches
 */
export function costsForModel(output: ProductCostsOutput): ProductCostsOutput {
  if (output.products.length <= MODEL_ROWS) return output;
  const products = output.products.slice(0, MODEL_ROWS);
  return { ...output, products, truncated: true };
}
