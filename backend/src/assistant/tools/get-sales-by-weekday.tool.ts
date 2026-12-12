import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import { resolvePeriod, type PeriodInput } from '../domain/periods.js';
import { weekdayName, type WeekdayName } from '../domain/weekdays.js';
import type { AnalyticsReader } from './tool-reads.js';

export type SalesByWeekdayInput = { periodo: PeriodInput };

export type WeekdaySalesView = {
  weekday: WeekdayName;
  nights: number;
  orders: number;
  revenue: string;
  averageOrders: string;
  averageRevenue: string;
};

export type SalesByWeekdayOutput = {
  from: string;
  to: string;
  weekdays: WeekdaySalesView[];
};

/**
 * Média por noite aberta de cada dia da semana (noite sem expediente fora; balcão e entrega, sem iFood).
 *
 * @example await tool.handle(call) // { weekdays: [{ weekday: 'sexta', averageRevenue: '1500.00', ... }] }
 */
export class GetSalesByWeekdayTool implements AssistantTool<
  SalesByWeekdayInput,
  SalesByWeekdayOutput
> {
  readonly name = 'get_sales_by_weekday';

  constructor(
    private readonly analytics: AnalyticsReader<'from' | 'to' | 'byWeekday'>,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<SalesByWeekdayInput>,
  ): Promise<SalesByWeekdayOutput> {
    const { from, to } = resolvePeriod(call.input().periodo, this.today());
    const report = await this.analytics.forRange(from, to);
    const weekdays = report.byWeekday.map((day) => ({
      weekday: weekdayName(day.weekday),
      nights: day.nights,
      orders: day.orders,
      revenue: day.revenue,
      averageOrders: day.averageOrders,
      averageRevenue: day.averageRevenue,
    }));
    return { from: report.from, to: report.to, weekdays };
  }
}
