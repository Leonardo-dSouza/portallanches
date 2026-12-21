import type { PeriodLabel } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { WeekdayRow } from '../contracts/report-rows.js';
import type { PeriodInput } from '../domain/periods.js';
import { weekdayName, type WeekdayName } from '../domain/weekdays.js';
import { answerPeriodOf } from './answer-period.js';
import type { AnalyticsReader, FirstSaleReader } from './tool-reads.js';

export type SalesByWeekdayInput = { periodo?: PeriodInput };

export type WeekdaySalesView = WeekdayRow & { weekday: WeekdayName };

export type SalesByWeekdayOutput = {
  period: PeriodLabel;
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
    private readonly analytics: AnalyticsReader<'byWeekday'>,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<SalesByWeekdayInput>,
  ): Promise<SalesByWeekdayOutput> {
    const { periodo } = call.input();
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const report = await this.analytics.forRange(period.from, period.to);
    const weekdays = report.byWeekday.map((day) => ({
      weekday: weekdayName(day.weekday),
      nights: day.nights,
      orders: day.orders,
      revenue: day.revenue,
      averageOrders: day.averageOrders,
      averageRevenue: day.averageRevenue,
    }));
    return { period, weekdays };
  }
}
