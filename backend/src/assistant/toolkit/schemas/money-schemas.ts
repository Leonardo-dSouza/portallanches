import { z } from 'zod';
import type {
  FiadoTotalsInput,
  FiadoTotalsOutput,
} from '../../tools/get-fiado-totals.tool.js';
import type {
  ProductCostsInput,
  ProductCostsOutput,
} from '../../tools/get-product-costs.tool.js';
import { moneySchema, percentSchema } from './shared-schemas.js';

export const productCostsInput: z.ZodType<ProductCostsInput> = z.strictObject({
  filtro: z.enum(['todos', 'abaixo_da_meta']),
  busca: z
    .string()
    .trim()
    .max(60)
    .nullable()
    .describe('Parte do nome do lanche, ou null para todos'),
});

export const productCostsOutput: z.ZodType<ProductCostsOutput> = z.strictObject(
  {
    products: z.array(
      z.strictObject({
        id: z.int(),
        name: z.string(),
        salePrice: moneySchema.nullable(),
        cmv: moneySchema,
        cmvComplete: z.boolean(),
        cmvPercent: percentSchema,
        profit: moneySchema.nullable(),
        marginPercent: percentSchema,
        profitTarget: percentSchema,
        belowTarget: z.boolean(),
      }),
    ),
    total: z.int(),
    truncated: z.boolean(),
    similarCount: z.int(),
    suggestions: z.array(z.string()),
  },
);

export const fiadoTotalsInput: z.ZodType<FiadoTotalsInput> = z.strictObject({});

export const fiadoTotalsOutput: z.ZodType<FiadoTotalsOutput> = z.strictObject({
  customers: z.int(),
  openTotal: moneySchema,
});
