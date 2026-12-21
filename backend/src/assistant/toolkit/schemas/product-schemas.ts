import { z } from 'zod';
import type {
  ProductSalesInput,
  ProductSalesOutput,
} from '../../tools/get-product-sales.tool.js';
import {
  itemRefSchema,
  moneySchema,
  optionalPeriodSchema,
  periodLabelSchema,
  salesTotalSchema,
} from './shared-schemas.js';

const missingTarget = (issue: { input?: unknown }): string =>
  `Entrada ${JSON.stringify(issue.input)} sem busca nem produtoIds: esperado { busca } ou { produtoIds }`;

export const productSalesInput: z.ZodType<ProductSalesInput> = z
  .strictObject({
    busca: z
      .string()
      .min(1)
      .max(60)
      .optional()
      .describe(
        'Como o dono falou ("cocas", "x salada"); o sistema acha os produtos e diz o que deixou de fora',
      ),
    produtoIds: z
      .array(z.int().positive())
      .min(1)
      .max(40)
      .optional()
      .describe(
        'Ids de produto devolvidos por esta ferramenta (sugestões, itens de fora)',
      ),
    periodo: optionalPeriodSchema,
  })
  .refine(
    (input) => input.busca !== undefined || input.produtoIds !== undefined,
    { error: missingTarget },
  );

const productRowSchema = z.strictObject({
  id: z.int(),
  name: z.string(),
  category: z.string(),
  active: z.boolean(),
  quantity: z.int(),
  revenue: moneySchema,
});

const comboLineSchema = z.strictObject({
  productId: z.int(),
  quantity: z.int(),
  combos: z.array(z.string()),
});

export const productSalesOutput: z.ZodType<ProductSalesOutput> =
  z.discriminatedUnion('found', [
    z.strictObject({
      found: z.literal(true),
      period: periodLabelSchema,
      rows: z.array(productRowSchema),
      total: salesTotalSchema,
      ifood: salesTotalSchema.nullable(),
      inCombos: z.array(comboLineSchema),
      similarCount: z.int(),
      leftOut: z.array(itemRefSchema),
      suggestions: z.array(itemRefSchema),
    }),
    z.strictObject({
      found: z.literal(false),
      busca: z.string(),
      period: periodLabelSchema,
      suggestions: z.array(itemRefSchema),
    }),
  ]);
