import { z } from 'zod';
import type { SalesTotals } from '../../../analytics/sales-summary.js';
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
import type {
  TopProductsInput,
  TopProductsOutput,
} from '../../tools/get-top-products.tool.js';
import {
  moneySchema,
  percentSchema,
  periodSchema,
  weekdaySchema,
} from './shared-schemas.js';

export const periodInputSchema: z.ZodType<
  SalesSummaryInput &
    SalesByWeekdayInput &
    TopProductsInput &
    ExpensesSummaryInput
> = z.strictObject({ periodo: periodSchema });

const totalsSchema: z.ZodType<SalesTotals> = z.strictObject({
  orders: z.int(),
  revenue: moneySchema,
  averageTicket: moneySchema,
  counter: z.int(),
  deliveries: z.int(),
  deliveryFees: moneySchema,
});

export const salesSummaryOutput: z.ZodType<SalesSummaryOutput> = z.strictObject(
  {
    from: z.string(),
    to: z.string(),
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
  },
);

export const salesByWeekdayOutput: z.ZodType<SalesByWeekdayOutput> =
  z.strictObject({
    from: z.string(),
    to: z.string(),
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
  from: z.string(),
  to: z.string(),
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
    from: z.string(),
    to: z.string(),
    expenses: z.strictObject({ count: z.int(), total: moneySchema }),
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
