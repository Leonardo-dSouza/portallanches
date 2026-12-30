import { z } from 'zod';
import type {
  ExpensesSummaryInput,
  ExpensesSummaryOutput,
} from '../../tools/get-expenses-summary.tool.js';
import type {
  SalesByWeekdayInput,
  SalesByWeekdayOutput,
} from '../../tools/get-sales-by-weekday.tool.js';
import type {
  SalesSummaryInput,
  SalesSummaryOutput,
} from '../../tools/get-sales-summary.tool.js';
import type {
  SalesByMonthInput,
  SalesByMonthOutput,
} from '../../tools/get-sales-by-month.tool.js';
import {
  RANKING_VIEWS,
  type TopProductsInput,
  type TopProductsOutput,
} from '../../tools/get-top-products.tool.js';
import type { SalesFigures } from '../../contracts/report-rows.js';
import {
  SALES_BREAKDOWNS,
  type SalesBreakdownInput,
  type SalesBreakdownOutput,
} from '../../tools/get-sales-breakdown.tool.js';
import {
  moneySchema,
  optionalPeriodSchema,
  percentSchema,
  periodLabelSchema,
  weekdaySchema,
} from './shared-schemas.js';

export const periodInputSchema: z.ZodType<
  SalesSummaryInput & SalesByWeekdayInput & ExpensesSummaryInput
> = z.strictObject({ periodo: optionalPeriodSchema });

export const topProductsInput: z.ZodType<TopProductsInput> = z.strictObject({
  por: z
    .enum(RANKING_VIEWS)
    .optional()
    .describe('Tabela mostrada: produto (padrão) ou categoria'),
  periodo: optionalPeriodSchema,
});

const totalsSchema: z.ZodType<SalesFigures> = z.strictObject({
  orders: z.int(),
  revenue: moneySchema,
  averageTicket: moneySchema,
  counter: z.int(),
  deliveries: z.int(),
  deliveryFees: moneySchema,
});

export const salesSummaryOutput: z.ZodType<SalesSummaryOutput> = z.strictObject(
  {
    period: periodLabelSchema,
    countedUntil: z.string(),
    totals: totalsSchema,
    previous: z.strictObject({
      from: z.string(),
      to: z.string(),
      totals: totalsSchema,
    }),
    changePercent: z.strictObject({
      revenue: percentSchema,
      orders: percentSchema,
      averageTicket: percentSchema,
      deliveries: percentSchema,
    }),
    ifood: z.strictObject({
      orders: z.int(),
      gross: moneySchema,
      commission: moneySchema,
      net: moneySchema,
    }),
    payments: z.strictObject({
      byMethod: z.array(
        z.strictObject({
          name: z.string(),
          orders: z.int(),
          total: moneySchema,
          byMode: z.array(
            z.strictObject({
              mode: z.enum(['CREDIT', 'DEBIT', 'PIX']),
              orders: z.int(),
              total: moneySchema,
            }),
          ),
        }),
      ),
      withoutMethod: z.strictObject({ orders: z.int(), total: moneySchema }),
    }),
    discounts: z.strictObject({ orders: z.int(), total: moneySchema }),
  },
);

export const salesByWeekdayOutput: z.ZodType<SalesByWeekdayOutput> =
  z.strictObject({
    period: periodLabelSchema,
    weekdays: z.array(
      z.strictObject({
        weekday: weekdaySchema,
        nights: z.int(),
        orders: z.int(),
        revenue: moneySchema,
        averageOrders: z.string(),
        averageRevenue: moneySchema,
      }),
    ),
  });

const salesLine = { quantity: z.int(), revenue: moneySchema };

export const topProductsOutput: z.ZodType<TopProductsOutput> = z.strictObject({
  period: periodLabelSchema,
  topProducts: z.array(
    z.strictObject({
      name: z.string(),
      categoryName: z.string(),
      ...salesLine,
    }),
  ),
  byCategory: z.array(
    z.strictObject({ categoryName: z.string(), ...salesLine }),
  ),
});

export const expensesSummaryOutput: z.ZodType<ExpensesSummaryOutput> =
  z.strictObject({
    period: periodLabelSchema,
    expenses: z.strictObject({
      count: z.int(),
      total: moneySchema,
      byType: z.array(
        z.strictObject({
          name: z.string(),
          count: z.int(),
          total: moneySchema,
        }),
      ),
    }),
    motoboy: z.strictObject({
      dailyRates: moneySchema,
      deliveryFees: moneySchema,
      totalCost: moneySchema,
    }),
  });

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthSchema = (description: string) =>
  z
    .string()
    .regex(MONTH, {
      error: (issue) =>
        `Mês ${String(issue.input)} fora do formato: esperado AAAA-MM`,
    })
    .optional()
    .describe(description);

export const salesByMonthInput: z.ZodType<SalesByMonthInput> = z.strictObject({
  deMes: monthSchema('Primeiro mês, AAAA-MM; sem ele, 6 meses antes de ateMes'),
  ateMes: monthSchema('Último mês, AAAA-MM; sem ele, o mês atual'),
  desdeOInicio: z
    .boolean()
    .optional()
    .describe('true = do mês da primeira venda até ateMes (ignora deMes)'),
});

const monthTotalSchema = z.strictObject({
  revenue: moneySchema,
  orders: z.int(),
});

export const salesByMonthOutput: z.ZodType<SalesByMonthOutput> = z.strictObject(
  {
    rows: z.array(
      z.strictObject({
        month: z.string(),
        revenue: moneySchema,
        orders: z.int(),
        byPayment: z.array(
          z.strictObject({ method: z.string(), total: moneySchema }),
        ),
        ifoodGross: moneySchema,
      }),
    ),
    total: monthTotalSchema,
    closedMonthsAverage: monthTotalSchema.nullable(),
    averagedMonths: z.array(z.string()),
    clamped: z.boolean(),
  },
);

export const salesBreakdownInput: z.ZodType<SalesBreakdownInput> =
  z.strictObject({
    por: z
      .enum(SALES_BREAKDOWNS)
      .describe('bairro = entregas por bairro; dia = noite a noite'),
    periodo: optionalPeriodSchema,
  });

const neighborhoodBreakdown = z.strictObject({
  por: z.literal('bairro'),
  period: periodLabelSchema,
  rows: z.array(
    z.strictObject({
      neighborhood: z.string(),
      deliveries: z.int(),
      revenue: moneySchema,
    }),
  ),
  deliveries: z.int(),
});

const dailyBreakdown = z.strictObject({
  por: z.literal('dia'),
  period: periodLabelSchema,
  rows: z.array(
    z.strictObject({
      businessDate: z.string(),
      weekday: weekdaySchema,
      orders: z.int(),
      revenue: moneySchema,
    }),
  ),
  total: monthTotalSchema,
});

export const salesBreakdownOutput: z.ZodType<SalesBreakdownOutput> =
  z.discriminatedUnion('por', [neighborhoodBreakdown, dailyBreakdown]);
