import type { PeriodLabel } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type {
  CategoryRow,
  RankedProductRow,
} from '../contracts/report-rows.js';
import type { PeriodInput } from '../domain/periods.js';
import { answerPeriodOf } from './answer-period.js';
import type { AnalyticsReader, FirstSaleReader } from './tool-reads.js';

export const RANKING_VIEWS = ['produto', 'categoria'] as const;

/** `por` escolhe a tabela do cartão; a saída traz as duas. */
export type TopProductsInput = {
  por?: (typeof RANKING_VIEWS)[number];
  periodo?: PeriodInput;
};

export type TopProductsOutput = {
  period: PeriodLabel;
  /** Os 10 que mais saíram. */
  topProducts: RankedProductRow[];
  byCategory: CategoryRow[];
};

type RankingFields = 'topProducts' | 'byCategory';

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
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<TopProductsInput>): Promise<TopProductsOutput> {
    const { periodo } = call.input();
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const report = await this.analytics.forRange(period.from, period.to);
    return {
      period,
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
