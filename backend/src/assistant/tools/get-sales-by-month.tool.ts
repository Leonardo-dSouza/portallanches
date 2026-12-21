import type { PeriodTotals } from '../../report/period-report.js';
import type {
  CardDraft,
  MonthRow,
  MonthTotal,
} from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import {
  closedMonths,
  monthlyTotals,
  requestedMonths,
  type MonthsInput,
} from '../domain/monthly-sales.js';
import { monthRange } from '../domain/periods.js';
import { monthlyOptions } from '../domain/refine-options.js';
import type {
  AnalyticsReader,
  FirstSaleReader,
  PeriodTotalsReader,
} from './tool-reads.js';

/** AAAA-MM; sem nada, os últimos 6 meses. `desdeOInicio` parte do mês da primeira venda. */
export type SalesByMonthInput = MonthsInput;

export type SalesByMonthOutput = {
  rows: MonthRow[];
  total: MonthTotal;
  closedMonthsAverage: MonthTotal | null;
  /** Meses que entraram na média (o cartão diz quais). */
  averagedMonths: string[];
  /** Pedido passou de 13 meses: ficaram os últimos 13. */
  clamped: boolean;
};

type PaymentFields = 'byPaymentMethod' | 'ifood';

const monthRowOf = (
  month: string,
  totals: { revenue: string; orders: number },
  payments: Pick<PeriodTotals, PaymentFields>,
): MonthRow => ({
  month,
  revenue: totals.revenue,
  orders: totals.orders,
  byPayment: payments.byPaymentMethod.map((method) => ({
    method: method.name,
    total: method.total,
  })),
  ifoodGross: payments.ifood.gross,
});

/**
 * Série de vendas por mês: faturamento e pedidos como a Análise (sem iFood), o que entrou por forma de
 * pagamento e o iFood bruto como o resumo de vendas; total e média dos meses fechados.
 *
 * @example await tool.handle(call) // { rows: [{ month: '2026-11', revenue: '3000.00', ... }], averagedMonths: ['2026-10', '2026-11'] }
 */
export class GetSalesByMonthTool implements AssistantTool<
  SalesByMonthInput,
  SalesByMonthOutput
> {
  readonly name = 'get_sales_by_month';

  constructor(
    private readonly analytics: AnalyticsReader<'totals'>,
    private readonly reports: PeriodTotalsReader<PaymentFields>,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SalesByMonthInput>): Promise<SalesByMonthOutput> {
    const today = this.today();
    const firstSaleDate = await this.firstSale.firstSaleDate();
    const { months, clamped } = requestedMonths(
      call.input(),
      today,
      firstSaleDate,
    );
    const rows: MonthRow[] = [];
    // Um mês por vez: 13 relatórios em paralelo pesariam no Postgres do note (risco 15).
    for (const month of months) rows.push(await this.monthOf(month, today));
    const averagedMonths = closedMonths(months, today, firstSaleDate);
    const totals = monthlyTotals(rows, averagedMonths);
    return { rows, ...totals, averagedMonths, clamped };
  }

  private async monthOf(month: string, today: string): Promise<MonthRow> {
    const { from, to } = monthRange(month, today);
    const [sales, period] = await Promise.all([
      this.analytics.forRange(from, to),
      this.reports.forRange(from, to),
    ]);
    return monthRowOf(month, sales.totals, period.totals);
  }
}

/**
 * Cartão `monthly_sales` com os intervalos prontos (3 meses, 6 meses, desde o início).
 *
 * @example salesByMonthCard(output, '2026-12-20', '2026-09-12').options.length // 3
 */
export function salesByMonthCard(
  output: SalesByMonthOutput,
  today: string,
  firstSaleDate: string | null,
): CardDraft {
  return {
    body: { kind: 'monthly_sales', ...output },
    options: monthlyOptions(today, firstSaleDate),
  };
}
