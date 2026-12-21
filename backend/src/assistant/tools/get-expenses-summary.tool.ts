import type { AnalyticsReport } from '../../analytics/analytics-report.js';
import type { PeriodTotals } from '../../report/period-report.js';
import type { PeriodLabel } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type {
  ExpenseTypeRow,
  MotoboyFigures,
} from '../contracts/report-rows.js';
import type { PeriodInput } from '../domain/periods.js';
import { answerPeriodOf } from './answer-period.js';
import type {
  AnalyticsReader,
  FirstSaleReader,
  PeriodTotalsReader,
} from './tool-reads.js';

export type ExpensesSummaryInput = { periodo?: PeriodInput };

export type ExpensesSummaryOutput = {
  period: PeriodLabel;
  expenses: { count: number; total: string; byType: ExpenseTypeRow[] };
  motoboy: MotoboyFigures;
};

const expensesView = (
  expenses: AnalyticsReport['expenses'],
): ExpensesSummaryOutput['expenses'] => ({
  count: expenses.count,
  total: expenses.total,
  byType: expenses.byType.map(({ name, count, total }) => ({
    name,
    count,
    total,
  })),
});

const motoboyView = (motoboy: PeriodTotals['motoboy']): MotoboyFigures => ({
  dailyRates: motoboy.dailyRates,
  deliveryFees: motoboy.deliveryFees,
  totalCost: motoboy.totalCost,
});

/**
 * Gastos lançados no período (total e cada tipo, como na Análise) e o custo dos motoboys à parte (diárias + taxas).
 *
 * @example await tool.handle(call) // { expenses: { count: 12, total: '3400.00', byType: [...] }, motoboy: { totalCost: '900.00', ... } }
 */
export class GetExpensesSummaryTool implements AssistantTool<
  ExpensesSummaryInput,
  ExpensesSummaryOutput
> {
  readonly name = 'get_expenses_summary';

  constructor(
    private readonly analytics: AnalyticsReader<'expenses'>,
    private readonly reports: PeriodTotalsReader<'motoboy'>,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<ExpensesSummaryInput>,
  ): Promise<ExpensesSummaryOutput> {
    const { periodo } = call.input();
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const [sales, report] = await Promise.all([
      this.analytics.forRange(period.from, period.to),
      this.reports.forRange(period.from, period.to),
    ]);
    const expenses = expensesView(sales.expenses);
    return { period, expenses, motoboy: motoboyView(report.totals.motoboy) };
  }
}
