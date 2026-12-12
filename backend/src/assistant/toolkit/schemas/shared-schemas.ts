import { z } from 'zod';
import { PERIOD_PRESETS, type PeriodInput } from '../../domain/periods.js';
import { WEEKDAY_NAMES } from '../../domain/weekdays.js';

/** Período pronto ou intervalo de datas (o backend resolve; o modelo não faz conta de data). */
export const periodSchema: z.ZodType<PeriodInput> = z.union([
  z.strictObject({
    preset: z.enum(PERIOD_PRESETS).describe('Período pronto'),
  }),
  z.strictObject({
    de: z.iso.date().describe('Primeiro dia, AAAA-MM-DD'),
    ate: z.iso.date().describe('Último dia, AAAA-MM-DD'),
  }),
]);

export const weekdaySchema = z.enum(WEEKDAY_NAMES);
export const supplyIdSchema = z
  .int()
  .positive()
  .describe('supplyId devolvido por find_supply');
/** Dinheiro como texto com 2 casas ("1234.50"), igual aos relatórios. */
export const moneySchema = z.string();
export const percentSchema = z.string().nullable();
