import type { AnalyticsReport } from '../../analytics/analytics-report.js';
import { weekdayOf } from '../../closing/business-date.js';
import type { MonthTotal, PeriodLabel } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { DailyRow, NeighborhoodRow } from '../contracts/report-rows.js';
import { limitDays, type PeriodInput } from '../domain/periods.js';
import { weekdayName } from '../domain/weekdays.js';
import { answerPeriodOf } from './answer-period.js';
import type { AnalyticsReader, FirstSaleReader } from './tool-reads.js';

export const SALES_BREAKDOWNS = ['bairro', 'dia'] as const;

export type SalesBreakdownInput = {
  por: (typeof SALES_BREAKDOWNS)[number];
  periodo?: PeriodInput;
};

export type SalesBreakdownOutput =
  | {
      por: 'bairro';
      period: PeriodLabel;
      /** Os 10 bairros com mais entregas, como na Análise. */
      rows: NeighborhoodRow[];
      /** Todas as entregas do período, inclusive as dos bairros fora da lista. */
      deliveries: number;
    }
  | { por: 'dia'; period: PeriodLabel; rows: DailyRow[]; total: MonthTotal };

type BreakdownFields = 'topNeighborhoods' | 'daily' | 'totals';
type BreakdownReport = Pick<AnalyticsReport, BreakdownFields>;

/** Uma linha por noite: passou de um mês, a tabela não se lê e o modelo paga por ela. */
const MAX_DAYS = 31;

function neighborhoodView(
  report: BreakdownReport,
  period: PeriodLabel,
): SalesBreakdownOutput {
  const rows = report.topNeighborhoods.map((row) => ({
    neighborhood: row.neighborhood,
    deliveries: row.deliveries,
    revenue: row.revenue,
  }));
  return { por: 'bairro', period, rows, deliveries: report.totals.deliveries };
}

function dailyView(
  report: BreakdownReport,
  period: PeriodLabel,
): SalesBreakdownOutput {
  const rows = report.daily
    .filter((night) => !night.noBusiness)
    .map((night) => ({
      businessDate: night.businessDate,
      weekday: weekdayName(weekdayOf(night.businessDate)),
      orders: night.orders,
      revenue: night.revenue,
    }));
  const { orders, revenue } = report.totals;
  return { por: 'dia', period, rows, total: { orders, revenue } };
}

/**
 * Vendas abertas por bairro (só entregas) ou noite a noite, com os números da Análise (sem iFood).
 *
 * @example await tool.handle(call) // { por: 'dia', rows: [{ businessDate: '2026-12-11', weekday: 'sexta', ... }] }
 */
export class GetSalesBreakdownTool implements AssistantTool<
  SalesBreakdownInput,
  SalesBreakdownOutput
> {
  readonly name = 'get_sales_breakdown';

  constructor(
    private readonly analytics: AnalyticsReader<BreakdownFields>,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<SalesBreakdownInput>,
  ): Promise<SalesBreakdownOutput> {
    const { por, periodo } = call.input();
    const asked = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const period = por === 'dia' ? limitDays(asked, MAX_DAYS) : asked;
    const report = await this.analytics.forRange(period.from, period.to);
    return por === 'dia'
      ? dailyView(report, period)
      : neighborhoodView(report, period);
  }
}
