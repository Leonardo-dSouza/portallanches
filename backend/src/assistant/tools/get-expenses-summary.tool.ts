import type { PeriodTotals } from '../../report/period-report.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import { resolvePeriod, type PeriodInput } from '../domain/periods.js';
import type { PeriodTotalsReader } from './tool-reads.js';

export type ExpensesSummaryInput = { periodo: PeriodInput };

export type ExpensesSummaryOutput = {
  from: string;
  to: string;
  expenses: PeriodTotals['expenses'];
  motoboy: PeriodTotals['motoboy'];
};

/**
 * Gastos lançados no período (quantidade e total) e o custo dos motoboys (diárias + taxas).
 *
 * @example await tool.handle(call) // { expenses: { count: 12, total: '3400.00' }, motoboy: { totalCost: '900.00', ... } }
 */
export class GetExpensesSummaryTool implements AssistantTool<
  ExpensesSummaryInput,
  ExpensesSummaryOutput
> {
  readonly name = 'get_expenses_summary';

  constructor(
    private readonly reports: PeriodTotalsReader<'expenses' | 'motoboy'>,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<ExpensesSummaryInput>,
  ): Promise<ExpensesSummaryOutput> {
    const { from, to } = resolvePeriod(call.input().periodo, this.today());
    const report = await this.reports.forRange(from, to);
    const { expenses, motoboy } = report.totals;
    return {
      from: report.from,
      to: report.to,
      expenses: { count: expenses.count, total: expenses.total },
      motoboy: {
        dailyRates: motoboy.dailyRates,
        deliveryFees: motoboy.deliveryFees,
        totalCost: motoboy.totalCost,
      },
    };
  }
}
