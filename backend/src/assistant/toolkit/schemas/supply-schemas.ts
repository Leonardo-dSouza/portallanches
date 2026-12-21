import { z } from 'zod';
import type { ForecastOrderInput } from '../../tools/forecast-supply-order.tool.js';
import type { ForecastOrderOutput } from '../../tools/forecast-supply-order.tool.js';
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
import type { SupplyTarget } from '../../tools/supply-pick.js';
import {
  itemRefSchema,
  moneySchema,
  periodLabelSchema,
  optionalPeriodSchema,
  weekdaySchema,
} from './shared-schemas.js';

/** Como o dono falou ou o id devolvido: a análise de nomes roda dentro da ferramenta. */
const supplyTarget = {
  busca: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe(
      'Como o dono falou ("pão", "queijo"); responde por todos os achados, até 10',
    ),
  insumoId: z
    .int()
    .positive()
    .optional()
    .describe(
      'insumoId devolvido por uma ferramenta de insumo (sugestão ou linha)',
    ),
};

/** Busca e id juntos valem: é o clique numa sugestão (o id escolhe, a busca vira apelido). */
function targetIssue(input: SupplyTarget, required: boolean): string | null {
  const shown = JSON.stringify(input);
  if (required && input.busca === undefined && input.insumoId === undefined) {
    return `Entrada ${shown} sem busca nem insumoId: esperado { busca } ou { insumoId }`;
  }
  return null;
}

/** Previsão e consumo precisam de um alvo (`required`); estoque e preços sem alvo listam tudo. */
const checkTarget =
  (required: boolean) =>
  (input: SupplyTarget, context: z.RefinementCtx): void => {
    const message = targetIssue(input, required);
    if (message) context.addIssue({ code: 'custom', message, input });
  };

const notFoundSchema = z.strictObject({
  found: z.literal(false),
  busca: z.string(),
  suggestions: z.array(itemRefSchema),
});

const foundOf = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.discriminatedUnion('found', [
    z.strictObject({
      found: z.literal(true),
      leftOut: z.array(itemRefSchema),
      ...shape,
    }),
    notFoundSchema,
  ]);

export const supplyConsumptionInput: z.ZodType<SupplyConsumptionInput> = z
  .strictObject({ ...supplyTarget, periodo: optionalPeriodSchema })
  .superRefine(checkTarget(true));

export const supplyConsumptionOutput: z.ZodType<SupplyConsumptionOutput> =
  foundOf({
    period: periodLabelSchema,
    rows: z.array(
      z.strictObject({
        supplyId: z.int(),
        supplyName: z.string(),
        countUnit: z.string(),
        total: z.number(),
        openNights: z.int(),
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
      }),
    ),
  });

export const forecastOrderInput: z.ZodType<ForecastOrderInput> = z
  .strictObject({
    ...supplyTarget,
    dias: z
      .array(weekdaySchema)
      .min(1)
      .max(7)
      .describe('Dias da semana a cobrir (próximas datas, hoje incluso)'),
  })
  .superRefine(checkTarget(true));

const sampleSchema = z.strictObject({
  businessDate: z.string(),
  quantity: z.number(),
});

export const forecastOrderOutput: z.ZodType<ForecastOrderOutput> = foundOf({
  rows: z.array(
    z.strictObject({
      supplyId: z.int(),
      supplyName: z.string(),
      countUnit: z.string(),
      days: z.array(
        z.strictObject({
          businessDate: z.string(),
          weekday: z.string(),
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
    }),
  ),
});

export const stockStatusInput: z.ZodType<StockStatusInput> = z
  .strictObject({ ...supplyTarget, filtro: z.enum(STOCK_FILTERS) })
  .superRefine(checkTarget(false));

const flagsSchema = z.strictObject({
  expired: z.boolean(),
  expiringSoon: z.boolean(),
  belowMin: z.boolean(),
  outOfStock: z.boolean(),
  oversold: z.boolean(),
});

export const stockStatusOutput: z.ZodType<StockStatusOutput> = foundOf({
  rows: z.array(
    z.strictObject({
      supplyId: z.int(),
      name: z.string(),
      countUnit: z.string(),
      tracked: z.boolean(),
      quantity: z.string().nullable(),
      minStock: z.string().nullable(),
      nextExpiry: z.string().nullable(),
      flags: flagsSchema,
    }),
  ),
  total: z.int(),
  truncated: z.boolean(),
});

export const supplyPricesInput: z.ZodType<SupplyPricesInput> = z
  .strictObject({
    ...supplyTarget,
    periodo: optionalPeriodSchema,
    ultimasCompras: z
      .int()
      .min(1)
      .max(20)
      .optional()
      .describe(
        'Quantas das últimas compras mostrar uma a uma ("últimas 2 compras" = 2)',
      ),
  })
  .superRefine((input, context) =>
    checkTarget(input.ultimasCompras !== undefined)(input, context),
  );

const paidSchema = z.strictObject({
  paidPerUnit: moneySchema,
  issuedAt: z.string(),
  textoDeTerceiro: z.strictObject({
    produto: z.string(),
    fornecedor: z.string(),
  }),
});

export const supplyPricesOutput: z.ZodType<SupplyPricesOutput> = foundOf({
  period: periodLabelSchema,
  rows: z.array(
    z.strictObject({
      supplyId: z.int(),
      supplyName: z.string(),
      countUnit: z.string(),
      last: paidSchema,
      cheapest: paidSchema,
      lowest: paidSchema,
      purchases: z
        .array(paidSchema.extend({ quantity: z.string() }))
        .optional(),
      spent: moneySchema,
      boughtQuantity: z.string(),
      averagePerUnit: moneySchema.nullable(),
      purchaseCount: z.int(),
    }),
  ),
  total: z.int(),
  truncated: z.boolean(),
  withoutPurchases: z.array(z.string()),
});
