import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import { resolvePeriod, type PeriodInput } from '../domain/periods.js';
import type { AnalyticsReader } from './tool-reads.js';

export type TopProductsInput = { periodo: PeriodInput };

type SalesLine = { quantity: number; revenue: string };

export type TopProductsOutput = {
  from: string;
  to: string;
  /** Os 10 que mais saíram. */
  topProducts: (SalesLine & { name: string; categoryName: string })[];
  byCategory: (SalesLine & { categoryName: string })[];
};

type RankingFields = 'from' | 'to' | 'topProducts' | 'byCategory';

/**
 * Os 10 produtos mais vendidos e as vendas por categoria do período (balcão e entrega, sem iFood).
 *
 * @example await tool.handle(call) // { topProducts: [{ name: 'X Bacon', quantity: 120, ... }] }
 */
export class GetTopProductsTool implements AssistantTool<
  TopProductsInput,
  TopProductsOutput
> {
  readonly name = 'get_top_products';

  constructor(
    private readonly analytics: AnalyticsReader<RankingFields>,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<TopProductsInput>): Promise<TopProductsOutput> {
    const { from, to } = resolvePeriod(call.input().periodo, this.today());
    const report = await this.analytics.forRange(from, to);
    return {
      from: report.from,
      to: report.to,
      topProducts: report.topProducts.map((product) => ({
        name: product.name,
        categoryName: product.categoryName,
        quantity: product.quantity,
        revenue: product.revenue,
      })),
      byCategory: report.byCategory.map((category) => ({
        categoryName: category.categoryName,
        quantity: category.quantity,
        revenue: category.revenue,
      })),
    };
  }
}
