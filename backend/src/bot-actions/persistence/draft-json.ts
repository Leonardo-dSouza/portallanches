import { z } from 'zod';
import type { ExpenseDetails } from '../domain/expense-draft.js';

// O formato do que fica em JSON no rascunho. Pode ter sido gravado por uma versão anterior do bot: fora do
// formato, vale como rascunho inexistente.

const MONEY = z.string().regex(/^\d+\.\d{2}$/);

const LINE = z.object({
  typed: z.string(),
  name: z.string(),
  supply: z.object({ id: z.number().int(), name: z.string() }).nullable(),
  settled: z.boolean(),
  quantity: z.string().nullable(),
  packageName: z.string().nullable(),
  amount: MONEY.nullable(),
});

const DETAILS = z.object({
  lines: z.array(LINE).min(1),
  amount: MONEY.nullable(),
  amountIs: z.enum(['full', 'paid']),
  discount: MONEY.nullable(),
  place: z.string().nullable(),
  placeSettled: z.boolean(),
  expenseTypeId: z.number().int().nullable(),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nightClosed: z.boolean(),
  summarized: z.boolean(),
  asked: z
    .object({
      field: z.enum([
        'item',
        'quantity',
        'amount',
        'discount',
        'place',
        'type',
        'date',
        'missing',
        'confirm',
      ]),
      line: z.number().int().min(0),
      until: z.iso.datetime(),
    })
    .nullable(),
});

/**
 * O lançamento guardado no rascunho; nulo se não estiver no formato.
 *
 * @example readDetails(row.details)?.lines[0].typed // 'gelo'
 */
export const readDetails = (json: unknown): ExpenseDetails | null =>
  DETAILS.safeParse(json).data ?? null;
