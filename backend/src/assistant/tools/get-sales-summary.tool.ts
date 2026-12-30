import type { AnalyticsReport } from '../../analytics/analytics-report.js';
import type { PaymentMode } from '../../orders/order-input.js';
import type { PeriodTotals } from '../../report/period-report.js';
import type { PeriodLabel } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type {
  IfoodFigures,
  SalesChange,
  SalesFigures,
} from '../contracts/report-rows.js';
import type { PeriodInput } from '../domain/periods.js';
import { answerPeriodOf } from './answer-period.js';
import type {
  AnalyticsReader,
  FirstSaleReader,
  PeriodTotalsReader,
} from './tool-reads.js';

export type SalesSummaryInput = { periodo?: PeriodInput };

export type SalesSummaryOutput = {
  period: PeriodLabel;
  /** Período em andamento conta só até hoje. */
  countedUntil: string;
  totals: SalesFigures;
  previous: { from: string; to: string; totals: SalesFigures };
  changePercent: SalesChange;
  ifood: IfoodFigures;
  /**
   * O que entrou por forma de pagamento nos caixas do período, como no Relatório do período (12/12: "quanto
   * entrou em dinheiro"). Inclui o fiado recebido, por isso a soma pode passar do faturamento.
   */
  payments: {
    byMethod: {
      name: string;
      orders: number;
      total: string;
      /** Crédito, débito e PIX das maquininhas; vazio nas outras formas. */
      byMode: { mode: PaymentMode; orders: number; total: string }[];
    }[];
    withoutMethod: { orders: number; total: string };
  };
  /** Pedidos com desconto e a soma (2026-12-30), já fora do faturamento. */
  discounts: { orders: number; total: string };
};

type PaymentFields =
  'ifood' | 'byPaymentMethod' | 'withoutPaymentMethod' | 'discounts';

type SalesFields = 'elapsedTo' | 'totals' | 'previous' | 'changes';

const totalsView = (totals: SalesFigures): SalesFigures => ({
  orders: totals.orders,
  revenue: totals.revenue,
  averageTicket: totals.averageTicket,
  counter: totals.counter,
  deliveries: totals.deliveries,
  deliveryFees: totals.deliveryFees,
});

function summaryView(
  sales: Pick<AnalyticsReport, SalesFields>,
  cash: Pick<PeriodTotals, PaymentFields>,
  period: PeriodLabel,
): SalesSummaryOutput {
  const { previous, changes } = sales;
  return {
    period,
    countedUntil: sales.elapsedTo,
    totals: totalsView(sales.totals),
    previous: {
      from: previous.from,
      to: previous.to,
      totals: totalsView(previous.totals),
    },
    changePercent: changesView(changes),
    ifood: ifoodView(cash.ifood),
    payments: paymentsView(cash),
    discounts: { orders: cash.discounts.count, total: cash.discounts.total },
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

const paymentsView = (
  period: Pick<PeriodTotals, 'byPaymentMethod' | 'withoutPaymentMethod'>,
): SalesSummaryOutput['payments'] => ({
  byMethod: period.byPaymentMethod.map((method) => ({
    name: method.name,
    orders: method.ordersCount,
    total: method.total,
    byMode: method.byMode.map(({ mode, ordersCount, total }) => ({
      mode,
      orders: ordersCount,
      total,
    })),
  })),
  withoutMethod: {
    orders: period.withoutPaymentMethod.count,
    total: period.withoutPaymentMethod.total,
  },
});

const ifoodView = (
  ifood: PeriodTotals['ifood'],
): SalesSummaryOutput['ifood'] => ({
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
    private readonly reports: PeriodTotalsReader<PaymentFields>,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SalesSummaryInput>): Promise<SalesSummaryOutput> {
    const { periodo } = call.input();
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const [sales, cash] = await Promise.all([
      this.analytics.forRange(period.from, period.to),
      this.reports.forRange(period.from, period.to),
    ]);
    return summaryView(sales, cash.totals, period);
  }
}
