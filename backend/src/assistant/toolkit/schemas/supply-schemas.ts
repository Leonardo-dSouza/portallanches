import { z } from 'zod';
import type {
  FindSupplyInput,
  FindSupplyOutput,
} from '../../tools/find-supply.tool.js';
import type {
  ForecastOrderInput,
  ForecastOrderOutput,
} from '../../tools/forecast-supply-order.tool.js';
import {
  STOCK_FILTERS,
  type StockStatusInput,
  type StockStatusOutput,
} from '../../tools/get-stock-status.tool.js';
import type {
  SupplyConsumptionInput,
  SupplyConsumptionOutput,
} from '../../tools/get-supply-consumption.tool.js';
import type {
  SupplyPricesInput,
  SupplyPricesOutput,
} from '../../tools/get-supply-prices.tool.js';
import {
  moneySchema,
  periodSchema,
  supplyIdSchema,
  weekdaySchema,
} from './shared-schemas.js';

export const findSupplyInput: z.ZodType<FindSupplyInput> = z.strictObject({
  busca: z.string().trim().min(2).max(60).describe('Nome ou parte do nome'),
});

export const findSupplyOutput: z.ZodType<FindSupplyOutput> = z.strictObject({
  matches: z.array(
    z.strictObject({
      supplyId: z.int(),
      name: z.string(),
      countUnit: z.string(),
    }),
  ),
  truncated: z.boolean(),
});

export const supplyConsumptionInput: z.ZodType<SupplyConsumptionInput> =
  z.strictObject({ insumoId: supplyIdSchema, periodo: periodSchema });

export const supplyConsumptionOutput: z.ZodType<SupplyConsumptionOutput> =
  z.strictObject({
    supplyId: z.int(),
    supplyName: z.string(),
    countUnit: z.string(),
    from: z.string(),
    to: z.string(),
    openNights: z.int(),
    total: z.number(),
    perNight: z.array(
      z.strictObject({
        businessDate: z.string(),
        weekday: weekdaySchema,
        quantity: z.number(),
      }),
    ),
    averageByWeekday: z.array(
      z.strictObject({
        weekday: weekdaySchema,
        nights: z.int(),
        average: z.number(),
      }),
    ),
  });

export const forecastOrderInput: z.ZodType<ForecastOrderInput> = z.strictObject(
  {
    insumoId: supplyIdSchema,
    dias: z
      .array(weekdaySchema)
      .min(1)
      .max(7)
      .describe('Dias da semana a cobrir (próximas datas, hoje incluso)'),
  },
);

const sampleSchema = z.strictObject({
  businessDate: z.string(),
  quantity: z.number(),
});

export const forecastOrderOutput: z.ZodType<ForecastOrderOutput> =
  z.strictObject({
    supplyId: z.int(),
    supplyName: z.string(),
    countUnit: z.string(),
    days: z.array(
      z.strictObject({
        businessDate: z.string(),
        weekday: weekdaySchema,
        samples: z.array(sampleSchema),
        average: z.number().nullable(),
      }),
    ),
    expected: z.number(),
    marginPercent: z.number(),
    withMargin: z.number(),
    balance: z.number(),
    balanceKnown: z.boolean(),
    toOrder: z.int(),
  });

export const stockStatusInput: z.ZodType<StockStatusInput> = z.strictObject({
  filtro: z.enum(STOCK_FILTERS),
  insumoId: supplyIdSchema.nullable(),
});

const flagsSchema = z.strictObject({
  expired: z.boolean(),
  expiringSoon: z.boolean(),
  belowMin: z.boolean(),
  outOfStock: z.boolean(),
  oversold: z.boolean(),
});

export const stockStatusOutput: z.ZodType<StockStatusOutput> = z.strictObject({
  items: z.array(
    z.strictObject({
      supplyId: z.int(),
      name: z.string(),
      countUnit: z.string(),
      quantity: z.string(),
      minStock: z.string().nullable(),
      nextExpiry: z.string().nullable(),
      flags: flagsSchema,
    }),
  ),
  total: z.int(),
  truncated: z.boolean(),
});

export const supplyPricesInput: z.ZodType<SupplyPricesInput> = z.strictObject({
  insumoId: supplyIdSchema.nullable(),
  periodo: periodSchema,
});

const paidSchema = z.strictObject({
  productName: z.string(),
  vendorName: z.string(),
  paidPerUnit: moneySchema,
  issuedAt: z.string(),
});

export const supplyPricesOutput: z.ZodType<SupplyPricesOutput> = z.strictObject(
  {
    from: z.string(),
    to: z.string(),
    supplies: z.array(
      z.strictObject({
        supplyId: z.int(),
        supplyName: z.string(),
        countUnit: z.string(),
        last: paidSchema,
        cheapest: paidSchema,
        spent: moneySchema,
        boughtQuantity: z.string(),
        averagePerUnit: moneySchema.nullable(),
        purchaseCount: z.int(),
      }),
    ),
    total: z.int(),
    truncated: z.boolean(),
  },
);
