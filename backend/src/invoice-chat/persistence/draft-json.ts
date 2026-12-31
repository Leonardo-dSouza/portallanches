import { z } from 'zod';
import type { PurchaseDocument } from '../../nfce/nfce-invoice.js';
import type { DraftChoices } from '../domain/draft-choices.js';

// O formato do que fica em JSON no rascunho. A nota pode ter sido gravada por uma versão anterior do
// bot: fora do formato, vale como rascunho inexistente.

const MONEY = z.string().regex(/^\d+\.\d{2}$/);
const POSITION = z.number().int().positive();

const ITEM = z.object({
  position: POSITION,
  code: z.string(),
  description: z.string(),
  quantity: z.string(),
  unit: z.string(),
  unitPrice: z.string(),
  total: MONEY,
});

const PURCHASE = z.object({
  issuerName: z.string(),
  issuerCnpj: z.string().regex(/^\d{14}$/),
  issuedAt: z.iso.datetime().transform((text) => new Date(text)),
  itemsTotal: MONEY,
  discount: MONEY,
  amountDue: MONEY,
  paymentLabel: z.string().nullable(),
  items: z.array(ITEM).min(1),
});

/** A nota com os três números, ou o cupom com os três nulos. */
const INVOICE = z.union([
  PURCHASE.extend({
    accessKey: z.string().regex(/^\d{44}$/),
    number: z.number().int(),
    series: z.number().int(),
  }),
  PURCHASE.extend({
    accessKey: z.null(),
    number: z.null(),
    series: z.null(),
  }),
]);

const LINK = z.object({
  code: z.string(),
  supplyId: z.number().int(),
  supplyName: z.string(),
  countUnit: z.string(),
  baseQuantity: z.string(),
  unit: z.string().nullable(),
  deductOnSale: z.boolean(),
  productName: z.string(),
  replaces: z.number().int().nullable(),
});

const LINKING = z.object({
  queue: z.array(POSITION),
  done: z.array(POSITION),
  supplyId: z.number().int().nullable(),
  until: z.iso.datetime(),
});

const CHOICES = z.object({
  outsidePositions: z.array(POSITION),
  itemDiscounts: z.array(z.object({ position: POSITION, discount: MONEY })),
  excludedStock: z.array(POSITION),
  // Com valor padrão: a nota aberta na versão anterior continua valendo.
  links: z.array(LINK).default([]),
  skippedCodes: z.array(z.string()).default([]),
  linking: LINKING.nullable().default(null),
  expenseTypeId: z.number().int().nullable(),
  description: z.string(),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const DRAFT = z.object({ invoice: INVOICE, choices: CHOICES });

/**
 * A nota e as escolhas guardadas no rascunho; nulo se não estiverem no formato.
 *
 * @example readDraftJson(row.invoice, row.choices)?.invoice.issuedAt // Date
 */
export function readDraftJson(
  invoice: unknown,
  choices: unknown,
): { invoice: PurchaseDocument; choices: DraftChoices } | null {
  return DRAFT.safeParse({ invoice, choices }).data ?? null;
}
