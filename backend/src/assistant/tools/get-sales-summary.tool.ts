import type { AnalyticsReport } from '../../analytics/analytics-report.js';
import type { SalesTotals } from '../../analytics/sales-summary.js';
import type { IfoodSummary } from '../../report/ifood-summary.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import { resolvePeriod, type PeriodInput } from '../domain/periods.js';
import type { AnalyticsReader, PeriodTotalsReader } from './tool-reads.js';

export type SalesSummaryInput = { periodo: PeriodInput };

export type SalesSummaryOutput = {
  from: string;
  to: string;
  /** Período em andamento conta só até hoje. */
  countedUntil: string;
  totals: SalesTotals;
  previous: { from: string; to: string; totals: SalesTotals };
  changePercent: {
    revenue: string | null;
    orders: string | null;
    averageTicket: string | null;
    deliveries: string | null;
  };
  ifood: { orders: number; gross: string; commission: string; net: string };
};

type SalesFields =
  'from' | 'to' | 'elapsedTo' | 'totals' | 'previous' | 'changes';

const totalsView = (totals: SalesTotals): SalesTotals => ({
  orders: totals.orders,
  revenue: totals.revenue,
  averageTicket: totals.averageTicket,
  counter: totals.counter,
  deliveries: totals.deliveries,
  deliveryFees: totals.deliveryFees,
});

function summaryView(
  sales: Pick<AnalyticsReport, SalesFields>,
  ifood: IfoodSummary,
): SalesSummaryOutput {
  const { previous, changes } = sales;
  return {
    from: sales.from,
    to: sales.to,
    countedUntil: sales.elapsedTo,
    totals: totalsView(sales.totals),
    previous: {
      from: previous.from,
      to: previous.to,
      totals: totalsView(previous.totals),
    },
    changePercent: changesView(changes),
    ifood: ifoodView(ifood),
  };
}

const changesView = (
  changes: AnalyticsReport['changes'],
): SalesSummaryOutput['changePercent'] => ({
  revenue: changes.revenue,
  orders: changes.orders,
  averageTicket: changes.averageTicket,
  deliveries: changes.deliveries,
});

const ifoodView = (ifood: IfoodSummary): SalesSummaryOutput['ifood'] => ({
  orders: ifood.count,
  gross: ifood.gross,
  commission: ifood.commission,
  net: ifood.net,
});

/**
 * Vendas do período (balcão e entrega, como a Análise) comparadas com o período anterior, e o iFood à parte.
 *
 * @example await tool.handle(call) // { totals: { revenue: '12000.00', ... }, ifood: { net: '800.00', ... } }
 */
export class GetSalesSummaryTool implements AssistantTool<
  SalesSummaryInput,
  SalesSummaryOutput
> {
  readonly name = 'get_sales_summary';

  constructor(
    private readonly analytics: AnalyticsReader<SalesFields>,
    private readonly reports: PeriodTotalsReader<'ifood'>,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SalesSummaryInput>): Promise<SalesSummaryOutput> {
    const { from, to } = resolvePeriod(call.input().periodo, this.today());
    const [sales, period] = await Promise.all([
      this.analytics.forRange(from, to),
      this.reports.forRange(from, to),
    ]);
    return summaryView(sales, period.totals.ifood);
  }
}
