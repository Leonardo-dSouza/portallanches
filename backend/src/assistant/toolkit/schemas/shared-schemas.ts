import { z } from 'zod';
import { PERIOD_PRESETS, type PeriodInput } from '../../domain/periods.js';
import { WEEKDAY_NAMES } from '../../domain/weekdays.js';

const outOfRangeMonth = (issue: { input?: unknown }): string =>
  `Mês ${String(issue.input)} fora de 1 a 12: esperado o número do mês`;

/** Período pronto, mês ou intervalo de datas (o backend resolve; o modelo não faz conta de data). */
export const periodSchema: z.ZodType<PeriodInput> = z.union([
  z.strictObject({
    preset: z.enum(PERIOD_PRESETS).describe('Período pronto'),
  }),
  z.strictObject({
    mes: z
      .int()
      .min(1, { error: outOfRangeMonth })
      .max(12, { error: outOfRangeMonth })
      .describe('Mês de 1 a 12 ("novembro" = 11)'),
    ano: z
      .int()
      .min(2026)
      .optional()
      .describe('Só se o dono disser o ano; sem ele, o mês mais recente'),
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
