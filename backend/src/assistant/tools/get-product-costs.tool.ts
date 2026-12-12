import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import type { ProductCostRow, ProductCostsReader } from './tool-reads.js';

export type ProductCostsInput = {
  filtro: 'todos' | 'abaixo_da_meta';
  busca: string | null;
};

export type ProductCostsOutput = {
  products: ProductCostRow[];
  total: number;
  truncated: boolean;
};

const MAX_PRODUCTS = 40;

const plain = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

const rowView = (row: ProductCostRow): ProductCostRow => ({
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

/**
 * CMV, % do CMV, lucro e margem de cada lanche contra a meta (Custos → Cardápio).
 *
 * @example await tool.handle(call) // { products: [{ name: 'X Bacon', cmv: '9.80', marginPercent: '58.0', ... }] }
 */
export class GetProductCostsTool implements AssistantTool<
  ProductCostsInput,
  ProductCostsOutput
> {
  readonly name = 'get_product_costs';

  constructor(private readonly costs: ProductCostsReader) {}

  async handle(call: ToolCall<ProductCostsInput>): Promise<ProductCostsOutput> {
    const { filtro, busca } = call.input();
    const search = busca ? plain(busca) : '';
    const rows = (await this.costs.sheet()).products
      .filter((row) => filtro === 'todos' || row.belowTarget)
      .filter((row) => plain(row.name).includes(search));
    return {
      products: rows.slice(0, MAX_PRODUCTS).map(rowView),
      total: rows.length,
      truncated: rows.length > MAX_PRODUCTS,
    };
  }
}
